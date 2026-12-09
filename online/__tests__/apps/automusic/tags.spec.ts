/* eslint-disable no-bitwise */
import { TextDecoder, TextEncoder } from "util";
import { readTags, TAG_READ_BYTES, tagsOfName } from "apps/automusic/tags";


// eslint-disable-next-line jest/require-hook
Object.assign(globalThis, { TextDecoder, TextEncoder });

const ascii = (text: string): number[] =>
  [...text].map((character) => character.codePointAt(0) ?? 0);
const utf8 = (text: string): number[] => [...new TextEncoder().encode(text)];
const u32 = (value: number): number[] => [
  (value >>> 24) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 8) & 0xff,
  value & 0xff,
];
const u32le = (value: number): number[] => [
  value & 0xff,
  (value >>> 8) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 24) & 0xff,
];
const synchsafe = (value: number): number[] => [
  (value >>> 21) & 0x7f,
  (value >>> 14) & 0x7f,
  (value >>> 7) & 0x7f,
  value & 0x7f,
];
const bytes = (...parts: (number[] | Uint8Array)[]): Uint8Array =>
  new Uint8Array(parts.flatMap((part) => [...part]));

const id3Frame = (version: 3 | 4, id: string, body: number[]): number[] => [
  ...ascii(id),
  ...(version === 4 ? synchsafe(body.length) : u32(body.length)),
  0,
  0,
  ...body,
];

const textFrame = (
  version: 3 | 4,
  id: string,
  text: string,
  encoding: 0 | 3 = 3
): number[] =>
  id3Frame(version, id, [
    encoding,
    ...(encoding === 0 ? ascii(text) : utf8(text)),
  ]);

const id3 = (version: 3 | 4, frames: number[][]): Uint8Array => {
  const body = frames.flat();

  return bytes(
    ascii("ID3"),
    [version, 0, 0],
    synchsafe(body.length),
    body,
    ascii("MP3 DATA")
  );
};

const flacBlock = (kind: number, body: number[], last: boolean): number[] => [
  (last ? 0x80 : 0) | kind,
  (body.length >>> 16) & 0xff,
  (body.length >>> 8) & 0xff,
  body.length & 0xff,
  ...body,
];

const vorbisBody = (comments: string[]): number[] => {
  const vendor = utf8("test");

  return [
    ...u32le(vendor.length),
    ...vendor,
    ...u32le(comments.length),
    ...comments.flatMap((comment) => [
      ...u32le(utf8(comment).length),
      ...utf8(comment),
    ]),
  ];
};

const oggPage = (body: number[], sequence: number): number[] => {
  const segments: number[] = [];
  let left = body.length;

  while (left >= 255) {
    segments.push(255);
    left -= 255;
  }
  segments.push(left);

  return [
    ...ascii("OggS"),
    0,
    sequence === 0 ? 2 : 0,
    ...Array.from({ length: 8 }, () => 0),
    ...u32le(1),
    ...u32le(sequence),
    ...u32le(0),
    segments.length,
    ...segments,
    ...body,
  ];
};

const atom = (type: string, body: number[]): number[] => [
  ...u32(8 + body.length),
  ...ascii(type),
  ...body,
];

const data = (flag: number, body: number[]): number[] =>
  atom("data", [...u32(flag), ...u32(0), ...body]);

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4];

describe("tags read from a file", () => {
  it("reads an ID3v2.3 tag: the texts, the year, the numbers, the genre and the cover", () => {
    const file = id3(3, [
      textFrame(3, "TIT2", "Three tones", 0),
      textFrame(3, "TPE1", "Autonomi samples"),
      textFrame(3, "TPE2", "Various"),
      textFrame(3, "TALB", "Samples"),
      textFrame(3, "TYER", "2026"),
      textFrame(3, "TRCK", "3/12"),
      textFrame(3, "TPOS", "1"),
      textFrame(3, "TCON", "(17)Rock"),
      id3Frame(3, "APIC", [
        0,
        ...ascii("image/jpeg"),
        0,
        3,
        ...ascii("Cover"),
        0,
        ...JPEG,
      ]),
    ]);
    const tags = readTags(file);

    expect(tags).toStrictEqual({
      album: "Samples",
      albumArtist: "Various",
      artist: "Autonomi samples",
      discNumber: 1,
      genre: "Rock",
      picture: {
        bytes: expect.any(Uint8Array) as Uint8Array,
        type: "image/jpeg",
      },
      title: "Three tones",
      trackNumber: 3,
      year: 2026,
    });
    expect([...(tags.picture?.bytes ?? [])]).toStrictEqual(JPEG);
  });

  it("reads an ID3v2.4 tag with TDRC and UTF-8, and takes the first frame of a kind", () => {
    const file = id3(4, [
      textFrame(4, "TIT2", "Été"),
      textFrame(4, "TIT2", "Second title"),
      textFrame(4, "TDRC", "2024-05-01T10:00"),
      textFrame(4, "TRCK", "7"),
    ]);

    expect(readTags(file)).toStrictEqual({
      title: "Été",
      trackNumber: 7,
      year: 2024,
    });
  });

  it("reads UTF-16 text with a byte order mark", () => {
    const text = "Hé";
    const utf16 = [
      0xff,
      0xfe,
      ...[...text].flatMap((character) => {
        const code = character.codePointAt(0) ?? 0;

        return [code & 0xff, code >> 8];
      }),
    ];
    const file = id3(3, [id3Frame(3, "TIT2", [1, ...utf16, 0, 0])]);

    expect(readTags(file).title).toBe("Hé");
  });

  it("reads a FLAC file's comments and picture", () => {
    const type = ascii("image/png");
    const pictureBlock = [
      ...u32(3),
      ...u32(type.length),
      ...type,
      ...u32(0),
      ...u32(300),
      ...u32(300),
      ...u32(24),
      ...u32(0),
      ...u32(4),
      0x89,
      0x50,
      0x4e,
      0x47,
    ];
    const file = bytes(
      ascii("fLaC"),
      flacBlock(
        0,
        Array.from({ length: 34 }, () => 0),
        false
      ),
      flacBlock(
        4,
        vorbisBody([
          "TITLE=Dawn chorus",
          "ARTIST=Night Shift",
          "ALBUM=Field recordings",
          "DATE=2025-03-04",
          "TRACKNUMBER=2",
          "DISCNUMBER=1",
          "GENRE=Ambient",
          "ALBUMARTIST=Various",
        ]),
        false
      ),
      flacBlock(6, pictureBlock, true)
    );
    const tags = readTags(file);

    expect(tags).toStrictEqual({
      album: "Field recordings",
      albumArtist: "Various",
      artist: "Night Shift",
      discNumber: 1,
      genre: "Ambient",
      picture: {
        bytes: expect.any(Uint8Array) as Uint8Array,
        type: "image/png",
      },
      title: "Dawn chorus",
      trackNumber: 2,
      year: 2025,
    });
    expect([...(tags.picture?.bytes ?? [])]).toStrictEqual([
      0x89, 0x50, 0x4e, 0x47,
    ]);
  });

  it("reads an Ogg Vorbis stream's comment header in its second page", () => {
    const header = [
      3,
      ...ascii("vorbis"),
      ...vorbisBody(["TITLE=Open field", "ARTIST=Road", "DATE=2023"]),
      1,
    ];
    const file = bytes(
      oggPage(
        [1, ...ascii("vorbis"), ...Array.from({ length: 23 }, () => 0)],
        0
      ),
      oggPage(header, 1)
    );

    expect(readTags(file)).toStrictEqual({
      artist: "Road",
      title: "Open field",
      year: 2023,
    });
  });

  it("reads an MP4 file's ilst atoms", () => {
    const ilst = atom("ilst", [
      ...atom("©nam", data(1, utf8("Together"))),
      ...atom("©ART", data(1, utf8("Night Shift"))),
      ...atom("aART", data(1, utf8("Various artists"))),
      ...atom("©alb", data(1, utf8("Everyone"))),
      ...atom("©day", data(1, utf8("2022-01-01"))),
      ...atom("©gen", data(1, utf8("Pop"))),
      ...atom("trkn", data(0, [0, 0, 0, 5, 0, 12, 0, 0])),
      ...atom("disk", data(0, [0, 0, 0, 2, 0, 2])),
      ...atom("covr", data(13, JPEG)),
    ]);
    const meta = atom("meta", [0, 0, 0, 0, ...ilst]);
    const file = bytes(
      atom("ftyp", ascii("M4A ")),
      atom("moov", atom("udta", meta))
    );

    expect(readTags(file)).toStrictEqual({
      album: "Everyone",
      albumArtist: "Various artists",
      artist: "Night Shift",
      discNumber: 2,
      genre: "Pop",
      picture: {
        bytes: expect.any(Uint8Array) as Uint8Array,
        type: "image/jpeg",
      },
      title: "Together",
      trackNumber: 5,
      year: 2022,
    });
  });

  it("gives nothing for a file of no known format, or a broken tag, and looks at the first 2 MB only", () => {
    expect(readTags(new Uint8Array([1, 2, 3]))).toStrictEqual({});
    expect(
      readTags(bytes(ascii("ID3"), [3, 0, 0, 0x7f, 0x7f, 0x7f, 0x7f]))
    ).toStrictEqual({});
    expect(TAG_READ_BYTES).toBe(2 * 1024 * 1024);
  });
});

describe("tags read off a file's name", () => {
  it("splits one ' - ' into the artist and the title, else takes the stem as the title", () => {
    expect(tagsOfName("Night Shift - After hours.mp3")).toStrictEqual({
      artist: "Night Shift",
      title: "After hours",
    });
    expect(tagsOfName("Three tones.flac")).toStrictEqual({
      title: "Three tones",
    });
    expect(tagsOfName("a - b - c.ogg")).toStrictEqual({ title: "a - b - c" });
  });
});
