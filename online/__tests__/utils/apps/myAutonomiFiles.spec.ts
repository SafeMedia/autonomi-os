import {
  CHUNK_RECORD_LENGTH,
  encodeDataMap,
  encodeManifest,
} from "utils/apps/antManifest";
import { manifestLinkOf, privateLinkOf } from "utils/apps/autonomiLinks";
import { type SyncRecord } from "utils/apps/fileSync";
import {
  linkOf,
  type MyFile,
  myFilesCounts,
  myFilesOf,
  myFilesShown,
} from "utils/apps/myAutonomiFiles";
import {
  type ListedAntFile,
  MAX_ANT_FILE_BYTES,
} from "utils/apps/privateAntFiles";
import {
  privateUploadOf,
  type UploadedFile,
  uploadedFileManifest,
} from "utils/apps/uploadedFile";
import { type UploadItem } from "utils/apps/uploads";


const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const ADDRESS = "52af8a18".repeat(8);
const OTHER_ADDRESS = "0be1a7e5".repeat(8);
const keyOf = (fill: number): string =>
  privateUploadOf(
    encodeDataMap({
      chunks: new Uint8Array(CHUNK_RECORD_LENGTH).fill(fill),
      kind: "embedded",
    })
  ).dataMap;
const KEY = keyOf(1);

const recordOf = (
  path: string,
  name: string,
  uploaded: UploadedFile,
  uploadedAt = T0
): SyncRecord => ({
  ...uploaded,
  blake3: "ab".repeat(32),
  contentType: "application/octet-stream",
  mtimeMs: T0 - 1000,
  name,
  path,
  size: 100,
  uploadedAt,
});

const uploadOf = (
  name: string,
  details: Partial<UploadItem> = {}
): UploadItem => ({
  cancellable: false,
  finishedAt: T0 - 5000,
  id: name,
  name,
  size: 10,
  source: "Paint",
  startedAt: T0 - 6000,
  state: "uploaded",
  statusText: "Uploaded.",
  ...details,
});

const antOf = (
  path: string,
  name: string,
  uploaded: UploadedFile,
  size = 100
): ListedAntFile => {
  const bytes = encodeManifest(uploadedFileManifest(name, size, uploaded));

  return { bytes, path, size: bytes.length };
};

const recordsOf = (...records: SyncRecord[]): ReadonlyMap<string, SyncRecord> =>
  new Map(records.map((record) => [record.path, record]));

const rowsOf = ({
  antFiles = [],
  history = [],
  records = [],
}: {
  antFiles?: ListedAntFile[];
  history?: UploadItem[];
  records?: SyncRecord[];
}): MyFile[] =>
  myFilesOf({ antFiles, history, records: recordsOf(...records) });

const namesOf = (files: readonly MyFile[]): string[] =>
  files.map(({ name }) => name);

describe("my files on Autonomi", () => {
  describe("its rows", () => {
    it("are one for each file on the network, however many of the records, the uploads and the Autonomi files know it", () => {
      const photoAnt = antOf(
        "/Users/Public/Desktop/photo.jpg.ant",
        "photo.jpg",
        {
          address: ADDRESS,
        }
      );
      const [photo, ...others] = rowsOf({
        antFiles: [photoAnt],
        history: [
          uploadOf("photo.jpg", { address: ADDRESS }),
          uploadOf("photo.jpg", {
            address: ADDRESS,
            finishedAt: T0 - 9000,
            id: "earlier",
            source: "File Explorer",
          }),
        ],
        records: [
          recordOf("/Users/Public/Pictures/photo.jpg", "photo.jpg", {
            address: ADDRESS,
          }),
        ],
      });

      expect(others).toStrictEqual([]);
      expect(photo).toStrictEqual({
        address: ADDRESS,
        antBytes: photoAnt.bytes,
        antPaths: ["/Users/Public/Desktop/photo.jpg.ant"],
        id: ADDRESS,
        kind: "public",
        name: "photo.jpg",
        paths: ["/Users/Public/Pictures/photo.jpg"],
        size: 100,
        source: "Paint",
        uploadedAt: T0,
      });
    });

    it("make a private file of the OS and the Autonomi file saved of it one row, by its key", () => {
      const [secret, ...others] = rowsOf({
        antFiles: [
          antOf("/Users/Public/Documents/secret.pdf.ant", "secret.pdf", {
            dataMap: KEY,
          }),
        ],
        records: [
          recordOf("/Users/Public/Documents/secret.pdf", "secret.pdf", {
            dataMap: KEY,
          }),
        ],
      });

      expect(others).toStrictEqual([]);
      expect(secret).toMatchObject({
        antPaths: ["/Users/Public/Documents/secret.pdf.ant"],
        id: KEY,
        kind: "private",
        paths: ["/Users/Public/Documents/secret.pdf"],
        record: { name: "secret.pdf", size: 100, uploaded: { dataMap: KEY } },
      });
    });

    it("list every place of the same upload, copies of a file of the OS and its Autonomi files, by path", () => {
      const rows = rowsOf({
        antFiles: [
          antOf("/Users/Public/Music/a.ant", "a.mp3", { address: ADDRESS }),
          antOf("/Users/Public/Desktop/a.ant", "a.mp3", { address: ADDRESS }),
        ],
        records: [
          recordOf("/Users/Public/Music/b.mp3", "b.mp3", { address: ADDRESS }),
          recordOf("/Users/Public/Music/a.mp3", "a.mp3", { address: ADDRESS }),
        ],
      });

      expect(
        rows.map(({ antPaths, name, paths }) => ({ antPaths, name, paths }))
      ).toStrictEqual([
        {
          antPaths: [
            "/Users/Public/Desktop/a.ant",
            "/Users/Public/Music/a.ant",
          ],
          name: "a.mp3",
          paths: ["/Users/Public/Music/a.mp3", "/Users/Public/Music/b.mp3"],
        },
      ]);
    });

    it("leave out the uploads that hold no address: private, failed or cancelled", () => {
      expect(
        rowsOf({
          history: [
            uploadOf("secret.pdf", { private: true }),
            uploadOf("failed.png", { address: ADDRESS, state: "failed" }),
            uploadOf("cancelled.png", { state: "cancelled" }),
            uploadOf("bad.png", { address: "not an address" }),
          ],
        })
      ).toStrictEqual([]);
    });

    it("say where a public file was uploaded from when no file of the OS is it now", () => {
      const rows = rowsOf({
        history: [
          uploadOf("old.png", {
            address: OTHER_ADDRESS,
            path: "/Users/Public/Pictures/old.png",
          }),
          uploadOf("photo.jpg", {
            address: ADDRESS,
            path: "/Users/Public/Pictures/photo.jpg",
          }),
        ],
        records: [
          recordOf("/Users/Public/Pictures/photo.jpg", "photo.jpg", {
            address: ADDRESS,
          }),
        ],
      });

      expect(rows.map(({ from, name }) => ({ from, name }))).toStrictEqual([
        { from: "/Users/Public/Pictures/old.png", name: "old.png" },
        { from: undefined, name: "photo.jpg" },
      ]);
    });

    it("make an Autonomi file of several files, one not read and one too large to read rows of their own", () => {
      const album = encodeManifest({
        entries: [
          {
            path: "one.mp3",
            size: 1,
            source: { address: ADDRESS, kind: "public" },
          },
          {
            path: "two.mp3",
            size: 2,
            source: {
              chunks: new Uint8Array(CHUNK_RECORD_LENGTH),
              kind: "embedded",
            },
          },
        ],
        name: "Album",
      });
      const garbled = Uint8Array.from(Buffer.from("not an Autonomi file"));

      expect(
        rowsOf({
          antFiles: [
            { bytes: album, path: "/Users/Public/Music/album.ant", size: 9 },
            { bytes: garbled, path: "/Users/Public/odd.ant", size: 20 },
            {
              path: "/Users/Public/Downloads/huge.ant",
              size: MAX_ANT_FILE_BYTES + 1,
            },
          ],
        })
      ).toStrictEqual([
        {
          antBytes: album,
          antPaths: ["/Users/Public/Music/album.ant"],
          count: 2,
          id: "ant:/Users/Public/Music/album.ant",
          kind: "private",
          name: "Album",
          paths: [],
        },
        {
          antPaths: ["/Users/Public/Downloads/huge.ant"],
          id: "ant:/Users/Public/Downloads/huge.ant",
          kind: "unread",
          name: "huge",
          paths: [],
          unread: "large",
        },
        {
          antPaths: ["/Users/Public/odd.ant"],
          id: "ant:/Users/Public/odd.ant",
          kind: "unread",
          name: "odd",
          paths: [],
          unread: "unreadable",
        },
      ]);
    });

    it("go by name, numbers by their value, case aside", () => {
      expect(
        namesOf(
          rowsOf({
            history: ["file10.png", "b.png", "A.png", "file9.png"].map(
              (name, index) =>
                uploadOf(name, {
                  address: String(index + 1).repeat(64),
                })
            ),
          })
        )
      ).toStrictEqual(["A.png", "b.png", "file9.png", "file10.png"]);
    });
  });

  describe("its pills and Find box", () => {
    const files = rowsOf({
      antFiles: [
        antOf("/Users/Public/Desktop/notes.txt.ant", "notes.txt", {
          dataMap: keyOf(2),
        }),
        {
          path: "/Users/Public/Downloads/huge.ant",
          size: MAX_ANT_FILE_BYTES + 1,
        },
      ],
      history: [uploadOf("Old.PNG", { address: OTHER_ADDRESS })],
      records: [
        recordOf("/Users/Public/Pictures/photo.jpg", "photo.jpg", {
          address: ADDRESS,
        }),
        recordOf("/Users/Public/Documents/secret.pdf", "secret.pdf", {
          dataMap: KEY,
        }),
      ],
    });

    it("count the files each pill shows", () => {
      expect(myFilesCounts(files)).toStrictEqual({
        all: 5,
        ant: 2,
        private: 2,
        public: 2,
      });
    });

    it("show the public files, the private ones, or those an Autonomi file stands for", () => {
      expect(
        (["all", "public", "private", "ant"] as const).map((filter) =>
          namesOf(myFilesShown(files, filter, ""))
        )
      ).toStrictEqual([
        ["huge", "notes.txt", "Old.PNG", "photo.jpg", "secret.pdf"],
        ["Old.PNG", "photo.jpg"],
        ["notes.txt", "secret.pdf"],
        ["huge", "notes.txt"],
      ]);
    });

    it("keep the files whose name, address or place holds the text, case and the spaces around it aside", () => {
      expect(
        [" old ", "PICTURES", ADDRESS.slice(10, 20), "zzz"].map((query) =>
          namesOf(myFilesShown(files, "all", query))
        )
      ).toStrictEqual([["Old.PNG"], ["photo.jpg"], ["photo.jpg"], []]);
    });

    it("keep within a pill", () => {
      expect(namesOf(myFilesShown(files, "private", "s"))).toStrictEqual([
        "notes.txt",
        "secret.pdf",
      ]);
      expect(namesOf(myFilesShown(files, "public", "secret"))).toStrictEqual(
        []
      );
    });
  });

  describe("a row's link", () => {
    it("is, for a private file of the OS, the link of the Autonomi file Save Autonomi file writes of it", () => {
      const [secret] = rowsOf({
        records: [
          recordOf("/Users/Public/Documents/secret.pdf", "secret.pdf", {
            dataMap: KEY,
          }),
        ],
      });

      expect(secret && linkOf(secret)).toBe(
        privateLinkOf("secret.pdf", 100, { dataMap: KEY })
      );
    });

    it("is an Autonomi file's own bytes where nothing else holds the key, or the file lists several", () => {
      const notes = antOf("/Users/Public/Desktop/notes.txt.ant", "notes.txt", {
        dataMap: keyOf(3),
      });
      const [row] = rowsOf({ antFiles: [notes] });

      expect(row && linkOf(row)).toBe(
        notes.bytes && manifestLinkOf(notes.bytes)
      );
    });

    it("is none for a public file, whose address is its link, or for an Autonomi file not read", () => {
      expect(
        rowsOf({
          antFiles: [
            { path: "/Users/Public/huge.ant", size: MAX_ANT_FILE_BYTES + 1 },
          ],
          history: [uploadOf("photo.jpg", { address: ADDRESS })],
        }).map((row) => linkOf(row))
      ).toStrictEqual([undefined, undefined]);
    });

    it("comes from an Autonomi file of it when the record's key is of a form this OS cannot write out, and is none without one", () => {
      const later = { dataMap: Buffer.from("later").toString("base64") };
      const record = recordOf("/Users/Public/new.bin", "new.bin", later);
      const [alone] = rowsOf({ records: [record] });

      expect(alone && linkOf(alone)).toBeUndefined();
      expect(
        linkOf({
          ...alone,
          antBytes: Uint8Array.of(1, 2, 3),
        })
      ).toBe(manifestLinkOf(Uint8Array.of(1, 2, 3)));
    });
  });
});
