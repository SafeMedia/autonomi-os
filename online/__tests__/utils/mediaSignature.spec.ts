import {
  hasSignatureStructure,
  MEDIA_SIGNATURE_BYTES,
  type MediaSignature,
  sniffMedia,
} from "utils/mediaSignature";


const hex = (value: string): Uint8Array =>
  Uint8Array.from(Buffer.from(value.replace(/\s/g, ""), "hex"));

const ascii = (value: string): Uint8Array =>
  Uint8Array.from(value, (character) => character.codePointAt(0) ?? 0);

const tsPacket = (start: string): string => start.padEnd(188 * 2, "f");

const textWithGAt = (...places: number[]): string => {
  const characters = [..."M3 S1000\n".repeat(100)];

  places.forEach((place) => {
    characters[place] = "G";
  });

  return characters.join("");
};

const TS_START =
  "474011100042f0250001c10000ff01ff0001fc80144812010646466d70656709536572766963653031777c43ca";

type Expected = Partial<MediaSignature>;

const VIDEOS: [string, string, Expected][] = [
  [
    "an MP4 with its index at the end (ffmpeg's default)",
    "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000000086672656500005ff36d646174",
    { browserType: "video/mp4", decoder: false, ext: ".mp4", kind: "video" },
  ],
  [
    "an MP4 with its index first (+faststart)",
    "000000206674797069736f6d0000020069736f6d69736f32617663316d703431000009686d6f6f760000006c6d766864",
    { ext: ".mp4", mime: "video/mp4" },
  ],
  [
    "a fragmented MP4",
    "000000246674797069736f6d0000020069736f6d69736f3669736f32617663316d703431000004ce6d6f6f760000006c",
    { ext: ".mp4", mime: "video/mp4" },
  ],
  [
    "a QuickTime movie",
    "0000001466747970717420200000020071742020000000087769646500005ff36d646174000002ae0605ffffaadc45e9",
    { browserType: "video/mp4", ext: ".mov", mime: "video/quicktime" },
  ],
  [
    "a QuickTime movie from before ftyp (that movie without its first box)",
    "000000087769646500005ff36d646174000002ae0605ffffaadc45e9",
    { browserType: "video/mp4", ext: ".mov" },
  ],
  [
    "a 3GP video",
    "000000206674797033677036000001003367703669736f6d69736f32617663310000000866726565000050736d646174",
    { browserType: "video/mp4", ext: ".3gp", mime: "video/3gpp" },
  ],
  [
    "an M4V video (ipod)",
    "00000020667479704d345620000002004d34562069736f6d69736f32617663310000000866726565000035746d646174",
    { browserType: "video/mp4", ext: ".m4v", mime: "video/x-m4v" },
  ],
  [
    "a WebM video (VP9 and Opus)",
    "1a45dfa39f4286810142f7810142f2810442f381084282847765626d4287810442858102185380670100000000006de0",
    { browserType: "video/webm", ext: ".webm", kind: "video" },
  ],
  [
    "a WebM with sound only",
    "1a45dfa39f4286810142f7810142f2810442f381084282847765626d428781044285810218538067010000000000278c",
    { browserType: "video/webm", ext: ".webm" },
  ],
  [
    "a Matroska video (H.264 and AAC)",
    "1a45dfa3a34286810142f7810142f2810442f381084282886d6174726f736b6142878104428581021853806701000000",
    { browserType: "video/webm", ext: ".mkv", mime: "video/x-matroska" },
  ],
  [
    "an Ogg Theora video (by hand: a first page holding Theora's identification header)",
    `4f67675300020000000000000000 01000000 00000000 00000000 01 2a
     807468656f7261 030201 000a0008 00`,
    { browserType: "video/ogg", ext: ".ogv", kind: "video" },
  ],
  [
    "an AVI video (MPEG-4 part 2 and MP3)",
    "5249464614000100415649204c495354ca2200006864726c61766968380000006a040100a86100000000000010090000",
    { decoder: true, ext: ".avi", kind: "video" },
  ],
  [
    "a Flash video",
    "464c5601050000000900000000120001250000000000000002000a6f6e4d65746144617461080000000d000864757261",
    { decoder: true, ext: ".flv" },
  ],
  [
    "a Windows Media video",
    "3026b2758e66cf11a6d900aa0062ce6ccf02000000000000060000000102a1dcab8c47a9cf118ee400c00c2053656800",
    { decoder: true, ext: ".wmv" },
  ],
  [
    "an MPEG program stream",
    "000001ba2100010001a1a1ad000001bb000ca1a1ad0421ffe0e0e6c0c020000001e007dc3100038e711100035f910000",
    { decoder: true, ext: ".mpg" },
  ],
  [
    "an MPEG-1 video stream",
    "000001b30a007813ffffe018000001b80008004000000100000ffff80000010123f87d29488bf4200941101c123f0130",
    { decoder: true, ext: ".mpg" },
  ],
  [
    "an MPEG transport stream (its first packet, five times)",
    tsPacket(TS_START).repeat(5),
    { decoder: true, ext: ".ts" },
  ],
  [
    "a transport stream with time codes (.m2ts; its first packet, five times)",
    `0ebf4622${tsPacket(TS_START)}`.repeat(5),
    { decoder: true, ext: ".ts" },
  ],
  [
    "an MP4 with a camera's own brand (by hand: its ftyp box)",
    "0000001c66747970584156430000000158415643 6d703432 69736f32",
    { browserType: "video/mp4", ext: ".mp4" },
  ],
];

const SOUNDS: [string, string, Expected][] = [
  [
    "an MP3 with an ID3 tag",
    "49443304000000000023545353450000000f0000034c61766636322e31322e3130300000000000000000000000fffb40",
    { browserType: "audio/mpeg", ext: ".mp3", kind: "audio" },
  ],
  [
    "an MP3 without a tag",
    "fffb50c400000a2c432e55948001811566233ad00007aac38e3385d364f1a1c1081c581f5e1f181c46041e89e5b32e5a",
    { ext: ".mp3", kind: "audio" },
  ],
  [
    "an AAC stream (ADTS)",
    "fff15040213ffcde02004c61766336322e32382e313030000260ac5ba9507226a578f5e3f7aeb896d5496a969524c93b",
    { browserType: "audio/aac", ext: ".aac", kind: "audio" },
  ],
  [
    "an M4A",
    "0000001c667479704d344120000002004d34412069736f6d69736f320000000866726565000044d86d646174de02004c",
    { browserType: "audio/mp4", ext: ".m4a", kind: "audio" },
  ],
  [
    "an Ogg Opus file",
    "4f67675300020000000000000000c7a06a4500000000acdce9cb01134f707573486561640101380180bb00000000004f",
    { browserType: "audio/ogg", ext: ".opus", kind: "audio" },
  ],
  [
    "an Ogg Vorbis file",
    "4f6767530002000000000000000017891bbd00000000ca6d8bf3011e01766f72626973000000000244ac000000000000",
    { browserType: "audio/ogg", ext: ".ogg", kind: "audio" },
  ],
  [
    "a WAV file",
    "5249464656b1020057415645666d7420100000000100010044ac000088580100020010004c4953541a000000494e464f",
    { browserType: "audio/wav", ext: ".wav", kind: "audio" },
  ],
  [
    "a FLAC file",
    "664c614300000022120012000001290004f20ac440f000015888555a3a071ab266166072d4ae6de448410400002e0d00",
    { browserType: "audio/flac", ext: ".flac", kind: "audio" },
  ],
];

const OTHERS: [string, string, string][] = [
  [
    "a JPEG photo",
    "ffd8ffe100984578696600004d4d002a000000080005011a0005000000010000004a011b000500000001000000520128",
    "a JPEG image",
  ],
  [
    "a PNG",
    "89504e470d0a1a0a0000000d4948445200000040000000400802000000250be689000000097048597300000001000000",
    "a PNG image",
  ],
  [
    "a GIF",
    "47494638396140004000f71f310000002400004800006c0000900000b40000d80000fc00000024002424004824006c24",
    "a GIF image",
  ],
  [
    "a BMP",
    "424d36300000000000003600000028000000400000004000000001001800000000000030000000000000000000000000",
    "a BMP image",
  ],
  [
    "a TIFF",
    "49492a0012270000e90015ff0000ff0000ff0000ff0000ff0000ff0000ff0000fffe002dff0000ff0000ff0000ff0000",
    "a TIFF image",
  ],
  [
    "a WebP icon",
    "52494646c602000057454250565038580a000000300000000f00000f000049434350c8010000000001c8000000000430",
    "a WebP image",
  ],
  [
    "an AVIF",
    "00000020667479706176696600000000617669666d6966316d6961664d413142000000f96d657461000000000000002f",
    "an AVIF image",
  ],
  [
    "a HEIC photo (by hand: its ftyp box)",
    "0000001866747970686569630000000068656963 6d696631",
    "a HEIF image",
  ],
  [
    "a HEIF picture whose own brand is not in the table (by hand: miaf, then mif1)",
    "00000018667479706d696166000000006d696166 6d696631",
    "a HEIF image",
  ],
  [
    "a Canon CR3 raw photo (by hand: its ftyp box)",
    "000000186674797063727820000000016372782069736f6d",
    "a Canon raw camera file",
  ],
  [
    "a ZIP",
    "504b0304140000000000169c475de64d66c00f0000000f000000090000006e6f",
    "a ZIP archive",
  ],
  [
    "a gzip",
    "1f8b08009e8fc66a0003cb2a2d2e5128cecf4d552849ad28e10200e64d66c00f000000",
    "a gzip archive",
  ],
  ["a 7z archive (by hand)", "377abcaf271c0004", "a 7z archive"],
  ["a RAR archive (by hand)", "526172211a0701000000", "a RAR archive"],
  ["a PDF", "255044462d312e370a", "a PDF document"],
  ["a WebAssembly module", "0061736d01000000", "a WebAssembly module"],
];

describe("media signatures", () => {
  it("looks at as many bytes as file-type does", () => {
    expect(MEDIA_SIGNATURE_BYTES).toBe(4100);
  });

  it.each(VIDEOS)("knows %s", (_label, bytes, expected) => {
    expect(sniffMedia(hex(bytes))).toMatchObject({
      kind: "video",
      ...expected,
    });
  });

  it.each(SOUNDS)("knows %s", (_label, bytes, expected) => {
    expect(sniffMedia(hex(bytes))).toMatchObject({
      decoder: false,
      ...expected,
    });
  });

  it.each(OTHERS)("names %s for a refusal", (_label, bytes, description) => {
    const found = sniffMedia(hex(bytes));

    expect(found?.description).toBe(description);
    expect(found?.kind).not.toBe("audio");
    expect(found?.kind).not.toBe("video");
  });

  it("tells the browser only types it plays, and leaves the rest to the decoder", () => {
    const found = [...VIDEOS, ...SOUNDS].map(([, bytes]) =>
      sniffMedia(hex(bytes))
    );
    const typesOf = (decoder: boolean): string[] =>
      [
        ...new Set(
          found
            .filter((signature) => signature?.decoder === decoder)
            .map((signature) => signature?.browserType ?? "")
        ),
      ].sort();

    expect(typesOf(false)).toStrictEqual([
      "audio/aac",
      "audio/flac",
      "audio/mp4",
      "audio/mpeg",
      "audio/ogg",
      "audio/wav",
      "video/mp4",
      "video/ogg",
      "video/webm",
    ]);
    expect(typesOf(true)).toStrictEqual([
      "video/mp2t",
      "video/mpeg",
      "video/x-flv",
      "video/x-ms-asf",
      "video/x-msvideo",
    ]);
  });

  it.each([
    ["nothing", ""],
    ["plain text", "just some text\n"],
    ["text that starts like an old QuickTime atom", "Get free stuff today"],
    ["text that starts like a BMP", "BM is a fine name for a dog"],
    [
      "text with a transport stream's sync byte at bytes 0 and 188",
      textWithGAt(0, 188),
    ],
    [
      "text with that byte at bytes 4 and 196 (as in .m2ts)",
      textWithGAt(4, 196),
    ],
    [
      "a UTF-16 text (its byte order mark looks like MPEG audio)",
      "ÿþh\u0000i\u0000",
    ],
    ["a cut-off ftyp box", "\u0000\u0000\u0000\u0018ftyp"],
  ])("knows nothing of %s", (_label, value) => {
    expect(sniffMedia(ascii(value))).toBeUndefined();
  });

  it("takes a GIF for a GIF even with a transport stream's sync byte at 188", () => {
    const bytes = new Uint8Array(200);

    bytes.set(ascii("GIF89a"));
    bytes[188] = 0x47;

    expect(sniffMedia(bytes)?.description).toBe("a GIF image");
  });

  it("takes EBML of another kind for neither WebM nor Matroska", () => {
    expect(sniffMedia(hex("1a45dfa38b4282856f74686572"))).toBeUndefined();
  });
});


const headOf = (label: string): Uint8Array =>
  hex(
    [...VIDEOS, ...SOUNDS, ...OTHERS].find(([row]) => row === label)?.[1] ?? ""
  );

const GIF_HEAD = Uint8Array.from([
  ...hex("474946383961 4000 4000 f71f31"),
  ...new Uint8Array(3 * 256),
  ...hex("21ff0b 4e45545343415045 322e30"),
]);

const PLAIN_PDF = ascii(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
);

const LETTER_HEADS: [string, Uint8Array, number][] = [
  ["an MP3's ID3 tag", headOf("an MP3 with an ID3 tag"), 16_527],
  ["a GIF, as far as the block after its colour table", GIF_HEAD, 1844],
  ["a bzip2 file", hex("425a6839314159265359088b164300000155800010400020"), 56],
  [
    "a PDF with its comment of bytes over 127",
    hex("255044462d312e330a25c4e5f2e5eba7f3a0d0c4c60a342030206f626a0a3c3c"),
    10_663,
  ],
  [
    "a PDF written as plain text (by hand: an object, no such comment)",
    PLAIN_PDF,
    PLAIN_PDF.length,
  ],
  ["a FLAC file", headOf("a FLAC file"), 32_436],
  ["an Ogg Opus file", headOf("an Ogg Opus file"), 18_432],
  ["an Ogg Vorbis file", headOf("an Ogg Vorbis file"), 7396],
  ["a WAV file", headOf("a WAV file"), 176_478],
  ["a WebP icon", headOf("a WebP icon"), 718],
  ["an AVI video", headOf("an AVI video (MPEG-4 part 2 and MP3)"), 65_564],
];

const TEXT_DECOYS = [
  "ID3 tags are how an MP3 file carries its title.",
  "GIF89a is the GIF with animation.",
  "BZh is how a bzip2 file starts.",
  "%PDF- starts every PDF file, then its version.",
  "fLaC: the four letters a FLAC file starts with.",
  "OggS pages carry an Ogg stream.",
  "RIFF is WAVE's container, and AVI's.",
];

describe("signatures made of letters", () => {
  it.each(LETTER_HEADS)(
    "finds its format's structure after them in %s",
    (_label, bytes, size) => {
      expect(sniffMedia(bytes)).toBeDefined();
      expect(hasSignatureStructure(bytes, size)).toBe(true);
    }
  );

  it.each(TEXT_DECOYS)(
    "finds none in text that starts with them: %s",
    (value) => {
      expect(sniffMedia(ascii(value))).toBeDefined();
      expect(hasSignatureStructure(ascii(value))).toBe(false);
    }
  );

  it("finds no RIFF file whose chunk is larger than the file", () => {
    expect(hasSignatureStructure(headOf("a WAV file"), 176_477)).toBe(false);
  });

  it("asks nothing more of a binary signature, or of no signature", () => {
    expect(hasSignatureStructure(headOf("a JPEG photo"))).toBe(true);
    expect(hasSignatureStructure(ascii("just some text\n"))).toBe(true);
  });
});
