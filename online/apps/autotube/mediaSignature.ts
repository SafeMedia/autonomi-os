/* eslint-disable no-bitwise */


export const MEDIA_SIGNATURE_BYTES = 4100;

export type MediaKind = "archive" | "audio" | "document" | "image" | "video";

export type MediaSignature = {
  browserType: string;
  decoder: boolean;
  description: string;
  ext: string;
  kind: MediaKind;
  mime: string;
};

const format = (
  kind: MediaKind,
  mime: string,
  ext: string,
  description: string,
  { browserType = mime, decoder = false } = {}
): MediaSignature => ({ browserType, decoder, description, ext, kind, mime });

const AS_MP4 = { browserType: "video/mp4" };

const DECODER = { decoder: true };

const FORMATS = {
  aac: format("audio", "audio/aac", ".aac", "an AAC sound file"),
  asf: format(
    "video",
    "video/x-ms-asf",
    ".wmv",
    "a Windows Media video",
    DECODER
  ),
  avi: format("video", "video/x-msvideo", ".avi", "an AVI video", DECODER),
  avif: format("image", "image/avif", ".avif", "an AVIF image"),
  bmp: format("image", "image/bmp", ".bmp", "a BMP image"),
  bzip2: format("archive", "application/x-bzip2", ".bz2", "a bzip2 archive"),
  cr3: format("image", "image/x-canon-cr3", ".cr3", "a Canon raw camera file"),
  flac: format("audio", "audio/flac", ".flac", "a FLAC sound file"),
  flv: format("video", "video/x-flv", ".flv", "a Flash video", DECODER),
  gif: format("image", "image/gif", ".gif", "a GIF image"),
  gzip: format("archive", "application/gzip", ".gz", "a gzip archive"),
  heif: format("image", "image/heif", ".heic", "a HEIF image"),
  jpeg: format("image", "image/jpeg", ".jpg", "a JPEG image"),
  m4a: format("audio", "audio/mp4", ".m4a", "an MPEG-4 sound file"),
  m4v: format("video", "video/x-m4v", ".m4v", "an MPEG-4 video", AS_MP4),
  mkv: format("video", "video/x-matroska", ".mkv", "a Matroska video", {
    browserType: "video/webm",
  }),
  mov: format("video", "video/quicktime", ".mov", "a QuickTime video", AS_MP4),
  mp3: format("audio", "audio/mpeg", ".mp3", "an MP3 sound file"),
  mp4: format("video", "video/mp4", ".mp4", "an MP4 video"),
  mpeg: format("video", "video/mpeg", ".mpg", "an MPEG video", DECODER),
  mpegTs: format(
    "video",
    "video/mp2t",
    ".ts",
    "an MPEG transport stream",
    DECODER
  ),
  oggAudio: format("audio", "audio/ogg", ".ogg", "an Ogg sound file"),
  oggVideo: format("video", "video/ogg", ".ogv", "an Ogg video"),
  opus: format("audio", "audio/ogg", ".opus", "an Opus sound file"),
  pdf: format("document", "application/pdf", ".pdf", "a PDF document"),
  png: format("image", "image/png", ".png", "a PNG image"),
  rar: format("archive", "application/vnd.rar", ".rar", "a RAR archive"),
  sevenZip: format(
    "archive",
    "application/x-7z-compressed",
    ".7z",
    "a 7z archive"
  ),
  threeG2: format("video", "video/3gpp2", ".3g2", "a 3GP video", AS_MP4),
  threeGp: format("video", "video/3gpp", ".3gp", "a 3GP video", AS_MP4),
  tiff: format("image", "image/tiff", ".tif", "a TIFF image"),
  wasm: format("document", "application/wasm", ".wasm", "a WebAssembly module"),
  wav: format("audio", "audio/wav", ".wav", "a WAV sound file"),
  webm: format("video", "video/webm", ".webm", "a WebM video"),
  webp: format("image", "image/webp", ".webp", "a WebP image"),
  xz: format("archive", "application/x-xz", ".xz", "an xz archive"),
  zip: format("archive", "application/zip", ".zip", "a ZIP archive"),
};

type Magic = { bytes: number[]; format: MediaSignature; offset?: number };

const text = (value: string): number[] =>
  [...value].map((character) => character.codePointAt(0) ?? 0);

const MAGIC: Magic[] = [
  { bytes: [0xff, 0xd8, 0xff], format: FORMATS.jpeg },
  { bytes: [0x89, ...text("PNG\r\n"), 0x1a, 0x0a], format: FORMATS.png },
  { bytes: text("GIF87a"), format: FORMATS.gif },
  { bytes: text("GIF89a"), format: FORMATS.gif },
  { bytes: [...text("BM"), -1, -1, -1, -1, 0, 0, 0, 0], format: FORMATS.bmp },
  { bytes: [...text("II*"), 0], format: FORMATS.tiff },
  { bytes: [...text("MM"), 0, 0x2a], format: FORMATS.tiff },
  { bytes: [...text("PK"), 3, 4], format: FORMATS.zip },
  { bytes: [...text("PK"), 5, 6], format: FORMATS.zip },
  { bytes: [...text("PK"), 7, 8], format: FORMATS.zip },
  { bytes: [...text("7z"), 0xbc, 0xaf, 0x27, 0x1c], format: FORMATS.sevenZip },
  { bytes: [...text("Rar!"), 0x1a, 0x07], format: FORMATS.rar },
  { bytes: [0x1f, 0x8b, 0x08], format: FORMATS.gzip },
  { bytes: text("BZh"), format: FORMATS.bzip2 },
  { bytes: [0xfd, ...text("7zXZ"), 0], format: FORMATS.xz },
  { bytes: text("%PDF-"), format: FORMATS.pdf },
  { bytes: [0, ...text("asm")], format: FORMATS.wasm },
  { bytes: [...text("FLV"), 1], format: FORMATS.flv },
  {
    bytes: [
      0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11, 0xa6, 0xd9, 0x00, 0xaa,
      0x00, 0x62, 0xce, 0x6c,
    ],
    format: FORMATS.asf,
  },
  { bytes: text("fLaC"), format: FORMATS.flac },
  { bytes: text("ID3"), format: FORMATS.mp3 },
  { bytes: [0, 0, 1, 0xba], format: FORMATS.mpeg },
  { bytes: [0, 0, 1, 0xb3], format: FORMATS.mpeg },
];

const matches = (
  bytes: Uint8Array,
  { bytes: signature, offset = 0 }: Pick<Magic, "bytes" | "offset">
): boolean =>
  bytes.length >= offset + signature.length &&
  signature.every((byte, index) => byte < 0 || bytes[offset + index] === byte);

const ascii = (bytes: Uint8Array, offset: number, length: number): string =>
  String.fromCodePoint(...bytes.subarray(offset, offset + length));

const indexOf = (bytes: Uint8Array, sequence: number[], from = 0): number => {
  for (let index = from; index <= bytes.length - sequence.length; index += 1) {
    if (matches(bytes, { bytes: sequence, offset: index })) return index;
  }

  return -1;
};

const BRANDS: [RegExp, MediaSignature][] = [
  [/^qt {2}$/, FORMATS.mov],
  [/^3g2/, FORMATS.threeG2],
  [/^3g/, FORMATS.threeGp],
  [/^(?:F4A|F4B|M4A|M4B|M4P) $/, FORMATS.m4a],
  [/^M4V/, FORMATS.m4v],
  [/^avi[fs]$/, FORMATS.avif],
  [/^(?:hei[cmsx]|hev[cmsx]|mif1|msf1)$/, FORMATS.heif],
  [/^crx $/, FORMATS.cr3],
];

const IMAGE_BRANDS = BRANDS.filter(([, { kind }]) => kind === "image");

const FTYP_COMPATIBLE_BRANDS = 16;

const ofBrand = (brand: string, brands = BRANDS): MediaSignature | undefined =>
  brands.find(([pattern]) => pattern.test(brand))?.[1];

const ftypFormat = (bytes: Uint8Array): MediaSignature => {
  const major = ofBrand(ascii(bytes, 8, 4));

  if (major) return major;

  const boxEnd = Math.min(
    ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0,
    bytes.length
  );

  for (let offset = FTYP_COMPATIBLE_BRANDS; offset + 4 <= boxEnd; offset += 4) {
    const image = ofBrand(ascii(bytes, offset, 4), IMAGE_BRANDS);

    if (image) return image;
  }

  return FORMATS.mp4;
};

const QUICKTIME_ATOMS = new Set([
  "free",
  "mdat",
  "moov",
  "pnot",
  "skip",
  "wide",
]);

const isoMedia = (bytes: Uint8Array): MediaSignature | undefined => {
  const box = ascii(bytes, 4, 4);

  if (
    box === "ftyp" &&
    bytes.length >= 12 &&
    bytes[0] === 0 &&
    bytes[1] === 0
  ) {
    return ftypFormat(bytes);
  }

  return bytes[0] === 0 && QUICKTIME_ATOMS.has(box) ? FORMATS.mov : undefined;
};

const vint = (
  bytes: Uint8Array,
  offset: number,
  keepMarker = false
): { length: number; value: number } | undefined => {
  const first = bytes[offset];

  if (first === undefined || first === 0) return undefined;

  const length = Math.clz32(first) - 23;

  if (length > 8 || offset + length > bytes.length) return undefined;

  let value = keepMarker ? first : first & (0xff >> length);

  for (let index = 1; index < length; index += 1) {
    value = value * 256 + bytes[offset + index];
  }

  return { length, value };
};

const EBML_DOC_TYPE = 0x42_82;

const ebmlDocType = (bytes: Uint8Array): string => {
  const headerSize = vint(bytes, 4);

  if (!headerSize) return "";

  let offset = 4 + headerSize.length;
  const end = Math.min(bytes.length, offset + headerSize.value);

  while (offset < end) {
    const id = vint(bytes, offset, true);
    const size = id && vint(bytes, offset + id.length);

    if (!id || !size) return "";

    const start = offset + id.length + size.length;

    if (id.value === EBML_DOC_TYPE) {
      return ascii(bytes, start, size.value).replace(/\0+$/, "");
    }

    offset = start + size.value;
  }

  return "matroska";
};

const matroska = (bytes: Uint8Array): MediaSignature | undefined => {
  if (!matches(bytes, { bytes: [0x1a, 0x45, 0xdf, 0xa3] })) return undefined;

  const docType = ebmlDocType(bytes);

  if (docType === "webm") return FORMATS.webm;

  return docType === "matroska" ? FORMATS.mkv : undefined;
};

const ogg = (bytes: Uint8Array): MediaSignature | undefined => {
  if (ascii(bytes, 0, 4) !== "OggS") return undefined;
  if (indexOf(bytes, [0x80, ...text("theora")]) >= 0) return FORMATS.oggVideo;

  return indexOf(bytes, text("OpusHead")) >= 0
    ? FORMATS.opus
    : FORMATS.oggAudio;
};

const riff = (bytes: Uint8Array): MediaSignature | undefined => {
  if (ascii(bytes, 0, 4) !== "RIFF") return undefined;

  switch (ascii(bytes, 8, 4)) {
    case "AVI ":
      return FORMATS.avi;
    case "WAVE":
      return FORMATS.wav;
    case "WEBP":
      return FORMATS.webp;
    default:
      return undefined;
  }
};

const TS_PACKET_BYTES = 188;
const TS_SYNC = 0x47;
const TS_PACKETS = 5;

const transportStream = (bytes: Uint8Array): MediaSignature | undefined =>
  [
    [0, TS_PACKET_BYTES],
    [4, TS_PACKET_BYTES + 4],
  ].some(([start, stride]) =>
    Array.from(
      { length: TS_PACKETS },
      (_, packet) => bytes[start + packet * stride]
    ).every((byte) => byte === TS_SYNC)
  )
    ? FORMATS.mpegTs
    : undefined;

const mpegAudio = (bytes: Uint8Array): MediaSignature | undefined => {
  const [first, second, third] = bytes;

  if (first !== 0xff || second === undefined || third === undefined) {
    return undefined;
  }
  if ((second & 0xf6) === 0xf0) return FORMATS.aac;

  const syncs = (second & 0xe0) === 0xe0;
  const layer = (second >> 1) & 0x3;
  const version = (second >> 3) & 0x3;
  const bitrate = third >> 4;
  const sampleRate = (third >> 2) & 0x3;

  return syncs &&
    (layer === 1 || layer === 2) &&
    version !== 1 &&
    bitrate !== 0xf &&
    sampleRate !== 0x3
    ? FORMATS.mp3
    : undefined;
};

const CHECKS: ((bytes: Uint8Array) => MediaSignature | undefined)[] = [
  isoMedia,
  matroska,
  ogg,
  riff,
  (bytes) => MAGIC.find((magic) => matches(bytes, magic))?.format,
  transportStream,
  mpegAudio,
];

export const formatOfName = (name: string): MediaSignature | undefined => {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot).toLowerCase() : "";
  const formats = Object.values(FORMATS);

  if (ext === ".ogg") return FORMATS.oggVideo;

  return (
    formats.find((known) => known.ext === ext && known.kind === "video") ??
    formats.find((known) => known.ext === ext)
  );
};

export const sniffMedia = (bytes: Uint8Array): MediaSignature | undefined => {
  for (const check of CHECKS) {
    const found = check(bytes);

    if (found) return found;
  }

  return undefined;
};

const uint32 = (bytes: Uint8Array, offset: number): number =>
  (bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)) >>>
  0;

const id3Header = (bytes: Uint8Array): boolean =>
  bytes.length >= 10 &&
  bytes[3] >= 2 &&
  bytes[3] <= 4 &&
  bytes[4] < 0xff &&
  bytes.subarray(6, 10).every((byte) => byte < 0x80);

const GIF_BLOCKS = new Set([0x21, 0x2c, 0x3b]);

const gifScreen = (bytes: Uint8Array): boolean => {
  const flags = bytes[10] ?? 0;
  const table = flags & 0x80 ? 3 * 2 ** ((flags & 0x07) + 1) : 0;

  return GIF_BLOCKS.has(bytes[13 + table]);
};

const bzip2Block = (bytes: Uint8Array): boolean =>
  bytes[3] >= 0x31 &&
  bytes[3] <= 0x39 &&
  [
    [0x31, 0x41, 0x59, 0x26, 0x53, 0x59],
    [0x17, 0x72, 0x45, 0x38, 0x50, 0x90],
  ].some((magic) => matches(bytes, { bytes: magic, offset: 4 }));

const pdfBody = (bytes: Uint8Array): boolean => {
  const head = ascii(bytes, 0, bytes.length);

  return (
    /^%PDF-[^\n\r]*[\n\r]+%\P{ASCII}{4}/u.test(head) ||
    /(?:^|\s)\d+\s+\d+\s+obj\b/.test(head)
  );
};

const flacStreamInfo = (bytes: Uint8Array): boolean =>
  bytes.length >= 8 &&
  (bytes[4] & 0x7f) === 0 &&
  matches(bytes, { bytes: [0, 0, 34], offset: 5 });

const oggPage = (bytes: Uint8Array): boolean => bytes[4] === 0;

const riffChunk = (bytes: Uint8Array, size: number): boolean => {
  if (bytes.length < 12) return false;

  const chunk = uint32(bytes, 4);

  return chunk >= 4 && chunk + 8 <= size;
};

const LETTER_SIGNATURES: [
  number[],
  (bytes: Uint8Array, size: number) => boolean,
][] = [
  [text("ID3"), id3Header],
  [text("GIF87a"), gifScreen],
  [text("GIF89a"), gifScreen],
  [text("BZh"), bzip2Block],
  [text("%PDF-"), pdfBody],
  [text("fLaC"), flacStreamInfo],
  [text("OggS"), oggPage],
  [text("RIFF"), riffChunk],
];

export const hasSignatureStructure = (
  bytes: Uint8Array,
  size = bytes.length
): boolean => {
  const [, structure] =
    LETTER_SIGNATURES.find(([letters]) => matches(bytes, { bytes: letters })) ??
    [];

  return structure ? structure(bytes, size) : true;
};

const isTextStart = (head: Uint8Array): boolean => {
  if (head.includes(0)) return false;

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });

    return true;
  } catch {
    return false;
  }
};

export const headFormat = (
  head: Uint8Array,
  size = head.length
): MediaSignature | undefined => {
  const first = head.subarray(0, MEDIA_SIGNATURE_BYTES);
  const found = sniffMedia(first);

  return found && (!isTextStart(first) || hasSignatureStructure(first, size))
    ? found
    : undefined;
};

export const formatOfType = (type: string): MediaSignature | undefined => {
  const formats = Object.values(FORMATS);

  return (
    formats.find(
      ({ browserType, mime }) => browserType === type && mime === type
    ) ?? formats.find(({ browserType }) => browserType === type)
  );
};
