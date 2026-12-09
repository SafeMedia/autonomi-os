/**
 * @jest-environment node
 */
/* eslint-disable no-bitwise */
import { readFileSync } from "fs";
import { join } from "path";
import { strToU8, zipSync } from "fflate";
import { headFormat, MEDIA_SIGNATURE_BYTES } from "utils/mediaSignature";


const zeros = (length: number): Uint8Array => new Uint8Array(length);

const ascii = (value: string): Uint8Array =>
  Uint8Array.from(value, (character) => character.codePointAt(0) ?? 0);

const put = (
  bytes: Uint8Array,
  offset: number,
  values: ArrayLike<number>
): Uint8Array => {
  bytes.set(values, offset);

  return bytes;
};

const uint32 = (value: number): number[] => [
  value & 0xff,
  (value >>> 8) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 24) & 0xff,
];

const swf = (signature: string): Uint8Array =>
  put(put(zeros(64), 0, ascii(signature)), 3, [10, ...uint32(4096)]);

const portable = (characteristics: number): Uint8Array => {
  const bytes = put(zeros(0x200), 0, ascii("MZ"));

  put(bytes, 0x3c, uint32(0x80));
  put(bytes, 0x80, [...ascii("PE"), 0, 0, 0x4c, 0x01]);

  return put(bytes, 0x80 + 22, [characteristics & 0xff, characteristics >> 8]);
};

const GAME_BOY_LOGO = [
  0xce, 0xed, 0x66, 0x66, 0xcc, 0x0d, 0x00, 0x0b, 0x03, 0x73, 0x00, 0x83, 0x00,
  0x0c, 0x00, 0x0d,
];

const gameBoy = (colorFlag = 0): Uint8Array => {
  const bytes = put(zeros(0x8000), 0x104, GAME_BOY_LOGO);

  put(bytes, 0x134, ascii("TETRIS"));
  bytes[0x143] = colorFlag;

  let checksum = 0;

  for (let at = 0x134; at <= 0x14c; at += 1) {
    checksum = (checksum - bytes[at] - 1) & 0xff;
  }

  bytes[0x14d] = checksum;

  return bytes;
};

const gameBoyAdvance = (): Uint8Array => {
  const bytes = put(zeros(0x200), 0, [0x2e, 0x00, 0x00, 0xea]);

  put(bytes, 0xa0, ascii("GAME TITLE"));
  bytes[0xb2] = 0x96;

  let complement = 0;

  for (let at = 0xa0; at <= 0xbc; at += 1) {
    complement = (complement - bytes[at]) & 0xff;
  }

  bytes[0xbd] = (complement - 0x19) & 0xff;

  return bytes;
};

type ZipEntry = [name: string, data: [Uint8Array, { level: 0 }] | Uint8Array];

const zip = (...files: ZipEntry[]): Uint8Array =>
  zipSync(Object.fromEntries(files));

const HEADS: [string, Uint8Array, string, string][] = [
  [
    "the animals database the launch ships",
    Uint8Array.from(
      readFileSync(join(process.cwd(), "samples/dbviewer/animals.sqlite"))
    ),
    ".sqlite",
    "database",
  ],
  ["an uncompressed Flash file", swf("FWS"), ".swf", "program"],
  ["a zlib-compressed Flash file", swf("CWS"), ".swf", "program"],
  ["a Windows program", portable(0x01_02), ".exe", "program"],
  ["a Windows library", portable(0x21_02), ".dll", "program"],
  [
    "a NES game",
    put(zeros(64), 0, [...ascii("NES"), 0x1a, 2, 1]),
    ".nes",
    "game",
  ],
  ["a Game Boy game", gameBoy(), ".gb", "game"],
  ["a Game Boy Color game", gameBoy(0x80), ".gbc", "game"],
  ["a Game Boy Advance game", gameBoyAdvance(), ".gba", "game"],
  [
    "a Nintendo 64 game",
    put(zeros(64), 0, [0x80, 0x37, 0x12, 0x40]),
    ".z64",
    "game",
  ],
  [
    "a Mega Drive game",
    put(zeros(0x200), 0x100, ascii("SEGA MEGA DRIVE ")),
    ".md",
    "game",
  ],
  [
    "a Word document",
    zip(
      ["[Content_Types].xml", strToU8("<Types/>")],
      ["word/document.xml", strToU8("<w:document/>")]
    ),
    ".docx",
    "document",
  ],
  [
    "an Excel workbook",
    zip(
      ["[Content_Types].xml", strToU8("<Types/>")],
      ["xl/workbook.xml", strToU8("<workbook/>")]
    ),
    ".xlsx",
    "document",
  ],
  [
    "an EPUB book",
    zip(
      ["mimetype", [strToU8("application/epub+zip"), { level: 0 }]],
      ["OEBPS/content.opf", strToU8("<package/>")]
    ),
    ".epub",
    "document",
  ],
  [
    "an OpenDocument text",
    zip(
      [
        "mimetype",
        [strToU8("application/vnd.oasis.opendocument.text"), { level: 0 }],
      ],
      ["content.xml", strToU8("<office:document-content/>")]
    ),
    ".odt",
    "document",
  ],
];

describe("the formats of the OS's apps, by their first bytes", () => {
  it.each(HEADS)("names %s", (_label, bytes, ext, kind) => {
    expect(
      headFormat(bytes.subarray(0, MEDIA_SIGNATURE_BYTES), bytes.length)
    ).toMatchObject({ ext, kind });
  });

  it("leaves any other ZIP a ZIP", () => {
    expect(headFormat(zip(["notes.txt", strToU8("some notes")]))?.ext).toBe(
      ".zip"
    );
  });

  it.each([
    "FWS is short for Flash Web Stream, among other things.",
    "MZ are the initials of Mark Zbikowski.",
  ])("takes no text for a program: %s", (value) => {
    expect(headFormat(ascii(value))).toBeUndefined();
  });

  it("takes no text with SEGA at 0x100 for a Mega Drive game", () => {
    const value = `${"a".repeat(0x100)}SEGA ${"b".repeat(0x100)}`;

    expect(headFormat(ascii(value))).toBeUndefined();
  });

  it("takes no Game Boy header whose checksum is wrong", () => {
    const bytes = gameBoy();

    bytes[0x14d] ^= 0xff;

    expect(headFormat(bytes)).toBeUndefined();
  });
});
