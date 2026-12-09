/* eslint-disable no-bitwise */
//   - MP4 / M4A: the moov.udta.meta.ilst atoms (©nam, ©ART, aART, ©alb,
//     ©day, trkn, disk, ©gen, covr), found by walking the atoms;

export const TAG_READ_BYTES = 2 * 1024 * 1024;
const MAX_TEXT = 400;
export const MAX_TAG_PICTURE_BYTES = 8 * 1024 * 1024;

export type TagPicture = { bytes: Uint8Array; type: string };

export type Tags = {
  album?: string;
  albumArtist?: string;
  artist?: string;
  discNumber?: number;
  genre?: string;
  picture?: TagPicture;
  title?: string;
  trackNumber?: number;
  year?: number;
};

const ascii = (bytes: Uint8Array, start: number, length: number): string =>
  String.fromCodePoint(...bytes.subarray(start, start + length));

const u32 = (bytes: Uint8Array, at: number): number =>
  ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

const u32le = (bytes: Uint8Array, at: number): number =>
  ((bytes[at + 3] << 24) | (bytes[at + 2] << 16) | (bytes[at + 1] << 8) | bytes[at]) >>> 0;

const u24 = (bytes: Uint8Array, at: number): number =>
  (bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2];

const synchsafe = (bytes: Uint8Array, at: number): number =>
  ((bytes[at] & 0x7f) << 21) |
  ((bytes[at + 1] & 0x7f) << 14) |
  ((bytes[at + 2] & 0x7f) << 7) |
  (bytes[at + 3] & 0x7f);

const decode = (bytes: Uint8Array, label: string): string => {
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
};

const clean = (text: string): string | undefined => {
  const cleaned = text.replace(/\0+$/, "").replace(/\0/g, " ").trim();

  return cleaned ? cleaned.slice(0, MAX_TEXT) : undefined;
};

const numberOf = (text?: string): number | undefined => {
  const match = /^\s*(\d{1,4})/.exec(text ?? "");

  return match ? Number(match[1]) : undefined;
};

const yearOf = (text?: string): number | undefined => {
  const match = /(\d{4})/.exec(text ?? "");

  return match ? Number(match[1]) : undefined;
};

const genreOf = (text?: string): string | undefined => {
  const cleaned = clean(text ?? "")?.replace(/^\(\d+\)/, "").trim();

  return cleaned || undefined;
};


const id3Text = (frame: Uint8Array): string | undefined => {
  if (frame.length < 2) return undefined;

  const encoding = frame[0];
  const body = frame.subarray(1);

  switch (encoding) {
    case 0:
      return clean(decode(body, "iso-8859-1"));
    case 1:
      return clean(decode(body, "utf-16"));
    case 2:
      return clean(decode(body, "utf-16be"));
    default:
      return clean(decode(body, "utf8"));
  }
};

const textEnd = (frame: Uint8Array, start: number, encoding: number): number => {
  if (encoding === 1 || encoding === 2) {
    for (let at = start; at + 1 < frame.length; at += 2) {
      if (frame[at] === 0 && frame[at + 1] === 0) return at;
    }

    return frame.length;
  }

  const end = frame.indexOf(0, start);

  return end === -1 ? frame.length : end;
};

const id3Picture = (frame: Uint8Array): TagPicture | undefined => {
  if (frame.length < 4) return undefined;

  const encoding = frame[0];
  const typeEnd = frame.indexOf(0, 1);

  if (typeEnd === -1) return undefined;

  let type = ascii(frame, 1, typeEnd - 1).toLowerCase();

  if (type === "jpg" || type === "jpeg") type = "image/jpeg";
  if (type === "png") type = "image/png";

  const descriptionStart = typeEnd + 2;
  const descriptionEnd = textEnd(frame, descriptionStart, encoding);
  const dataStart =
    descriptionEnd + (encoding === 1 || encoding === 2 ? 2 : 1);
  const bytes = frame.subarray(dataStart);

  if (bytes.length === 0 || bytes.length > MAX_TAG_PICTURE_BYTES) {
    return undefined;
  }

  return { bytes, type: type.startsWith("image/") ? type : "image/jpeg" };
};

const resynchronised = (bytes: Uint8Array): Uint8Array => {
  const out = new Uint8Array(bytes.length);
  let length = 0;

  for (let at = 0; at < bytes.length; at += 1) {
    out[length] = bytes[at];
    length += 1;
    if (bytes[at] === 0xff && bytes[at + 1] === 0x00) at += 1;
  }

  return out.subarray(0, length);
};

const readId3v2 = (bytes: Uint8Array): Tags | undefined => {
  if (bytes.length < 10 || ascii(bytes, 0, 3) !== "ID3") return undefined;

  const version = bytes[3];
  const flags = bytes[5];
  const size = synchsafe(bytes, 6);

  if (version < 3 || version > 4) return {};

  let body = bytes.subarray(10, 10 + size);

  if ((flags & 0x80) !== 0 && version === 3) body = resynchronised(body);

  let at = 0;

  if ((flags & 0x40) !== 0) {
    const extended = version === 4 ? synchsafe(body, 0) : u32(body, 0) + 4;

    at = Math.min(body.length, extended);
  }

  const tags: Tags = {};

  while (at + 10 <= body.length) {
    const id = ascii(body, at, 4);

    if (!/^[A-Z0-9]{4}$/.test(id)) break;

    const frameSize = version === 4 ? synchsafe(body, at + 4) : u32(body, at + 4);
    const frameFlags = body[at + 9];

    if (frameSize <= 0 || at + 10 + frameSize > body.length) break;

    let frame = body.subarray(at + 10, at + 10 + frameSize);

    if (version === 4 && (frameFlags & 0x02) !== 0) {
      frame = resynchronised(
        (frameFlags & 0x01) === 0 ? frame : frame.subarray(4)
      );
    } else if (version === 4 && (frameFlags & 0x01) !== 0) {
      frame = frame.subarray(4);
    }

    if ((version === 4 && (frameFlags & 0x0c) !== 0) || (version === 3 && (frameFlags & 0xc0) !== 0)) {
      // empty
    } else {
      switch (id) {
      case "TIT2":
        tags.title ??= id3Text(frame);
        break;
      case "TPE1":
        tags.artist ??= id3Text(frame);
        break;
      case "TPE2":
        tags.albumArtist ??= id3Text(frame);
        break;
      case "TALB":
        tags.album ??= id3Text(frame);
        break;
      case "TYER":
      case "TDRC":
      case "TDRL":
        tags.year ??= yearOf(id3Text(frame));
        break;
      case "TRCK":
        tags.trackNumber ??= numberOf(id3Text(frame));
        break;
      case "TPOS":
        tags.discNumber ??= numberOf(id3Text(frame));
        break;
      case "TCON":
        tags.genre ??= genreOf(id3Text(frame));
        break;
      case "APIC":
        tags.picture ??= id3Picture(frame);
        break;
      default:
        break;
    }
    }

    at += 10 + frameSize;
  }

  return tags;
};


const vorbisComments = (bytes: Uint8Array, start: number): { end: number; fields: Map<string, string>; } => {
  const fields = new Map<string, string>();
  let at = start;

  if (at + 4 > bytes.length) return { end: at, fields };

  const vendorLength = u32le(bytes, at);

  at += 4 + vendorLength;
  if (at + 4 > bytes.length) return { end: at, fields };

  const count = u32le(bytes, at);

  at += 4;
  for (let index = 0; index < count && at + 4 <= bytes.length; index += 1) {
    const length = u32le(bytes, at);

    at += 4;
    if (at + length > bytes.length) break;

    const text = decode(bytes.subarray(at, at + length), "utf8");
    const equals = text.indexOf("=");

    if (equals > 0) {
      const key = text.slice(0, equals).toUpperCase();

      if (!fields.has(key)) fields.set(key, text.slice(equals + 1));
    }

    at += length;
  }

  return { end: at, fields };
};

const tagsOfComments = (fields: Map<string, string>): Tags => ({
  album: clean(fields.get("ALBUM") ?? ""),
  albumArtist: clean(fields.get("ALBUMARTIST") ?? fields.get("ALBUM ARTIST") ?? ""),
  artist: clean(fields.get("ARTIST") ?? ""),
  discNumber: numberOf(fields.get("DISCNUMBER")),
  genre: genreOf(fields.get("GENRE")),
  title: clean(fields.get("TITLE") ?? ""),
  trackNumber: numberOf(fields.get("TRACKNUMBER")),
  year: yearOf(fields.get("DATE") ?? fields.get("YEAR")),
});

const flacPicture = (block: Uint8Array): TagPicture | undefined => {
  if (block.length < 32) return undefined;

  let at = 4;
  const typeLength = u32(block, at);

  at += 4;

  const type = ascii(block, at, typeLength).toLowerCase() || "image/jpeg";

  at += typeLength;

  const descriptionLength = u32(block, at);

  at += 4 + descriptionLength + 16;
  if (at + 4 > block.length) return undefined;

  const dataLength = u32(block, at);

  at += 4;
  if (dataLength === 0 || dataLength > MAX_TAG_PICTURE_BYTES || at + dataLength > block.length) {
    return undefined;
  }

  return { bytes: block.subarray(at, at + dataLength), type };
};

const withoutUndefined = (tags: Tags): Tags =>
  Object.fromEntries(
    Object.entries(tags).filter(([, value]) => value !== undefined)
  );


const readFlac = (bytes: Uint8Array): Tags | undefined => {
  if (bytes.length < 8 || ascii(bytes, 0, 4) !== "fLaC") return undefined;

  const tags: Tags = {};
  let at = 4;
  let last = false;

  while (!last && at + 4 <= bytes.length) {
    const header = bytes[at];

    last = (header & 0x80) !== 0;

    const type = header & 0x7f;
    const length = u24(bytes, at + 1);

    at += 4;
    if (at + length > bytes.length) break;
    if (type === 4) {
      Object.assign(tags, withoutUndefined(tagsOfComments(vorbisComments(bytes, at).fields)));
    } else if (type === 6 && !tags.picture) {
      tags.picture = flacPicture(bytes.subarray(at, at + length));
    }

    at += length;
  }

  return tags;
};

const base64Bytes = (text: string): Uint8Array | undefined => {
  try {
    const binary = atob(text.replace(/\s+/g, ""));
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.codePointAt(index) ?? 0;
    }

    return bytes;
  } catch {
    return undefined;
  }
};

const readOgg = (bytes: Uint8Array): Tags | undefined => {
  if (bytes.length < 28 || ascii(bytes, 0, 4) !== "OggS") return undefined;

  const body: number[] = [];
  let at = 0;

  while (at + 27 <= bytes.length && ascii(bytes, at, 4) === "OggS") {
    const segments = bytes[at + 26];
    const table = bytes.subarray(at + 27, at + 27 + segments);
    const length = table.reduce((sum, value) => sum + value, 0);
    const start = at + 27 + segments;

    for (let index = start; index < Math.min(start + length, bytes.length); index += 1) {
      body.push(bytes[index]);
    }

    at = start + length;
  }

  const joined = new Uint8Array(body);
  const text = ascii(joined, 0, Math.min(joined.length, 4096));
  const vorbisAt = text.indexOf("\u0003vorbis");
  const opusAt = text.indexOf("OpusTags");
  const start = vorbisAt === -1 ? opusAt === -1 ? -1 : opusAt + 8 : vorbisAt + 7;

  if (start === -1) return {};

  const { fields } = vorbisComments(joined, start);
  const tags = withoutUndefined(tagsOfComments(fields));
  const picture = fields.get("METADATA_BLOCK_PICTURE");

  if (picture) {
    const block = base64Bytes(picture);

    if (block) tags.picture = flacPicture(block);
  }

  return tags;
};


const atomsOf = (bytes: Uint8Array, start: number, end: number): { body: Uint8Array; type: string; }[] => {
  const atoms: { body: Uint8Array; type: string; }[] = [];
  let at = start;

  while (at + 8 <= end) {
    let size = u32(bytes, at);
    const type = ascii(bytes, at + 4, 4);
    let header = 8;

    if (size === 1 && at + 16 <= end) {
      size = u32(bytes, at + 12);
      header = 16;
    } else if (size === 0) {
      size = end - at;
    }

    if (size < header || at + size > end) break;

    atoms.push({ body: bytes.subarray(at + header, at + size), type });
    at += size;
  }

  return atoms;
};

const ilstData = (item: Uint8Array): { bytes: Uint8Array; flag: number; } | undefined => {
  const data = atomsOf(item, 0, item.length).find(({ type }) => type === "data");

  if (!data || data.body.length < 8) return undefined;

  return { bytes: data.body.subarray(8), flag: u32(data.body, 0) & 0xffffff };
};

const textOf = (item: Uint8Array): string | undefined => {
  const data = ilstData(item);

  return data ? clean(decode(data.bytes, "utf8")) : undefined;
};

const findAtom = (bytes: Uint8Array, path: string[], start = 0, end = bytes.length): Uint8Array | undefined => {
  let box: Uint8Array | undefined = bytes.subarray(start, end);

  for (const name of path) {
    if (!box) return undefined;

    const found: { body: Uint8Array; type: string; } | undefined = atomsOf(box, 0, box.length).find(({ type }) => type === name);

    if (!found) return undefined;

    box = name === "meta" ? found.body.subarray(4) : found.body;
  }

  return box;
};


const readMp4 = (bytes: Uint8Array): Tags | undefined => {
  if (bytes.length < 12 || ascii(bytes, 4, 4) !== "ftyp") return undefined;

  const ilst = findAtom(bytes, ["moov", "udta", "meta", "ilst"]);

  if (!ilst) return {};

  const tags: Tags = {};

  atomsOf(ilst, 0, ilst.length).forEach(({ body, type }) => {
    switch (type) {
      case "©nam":
        tags.title ??= textOf(body);
        break;
      case "©ART":
        tags.artist ??= textOf(body);
        break;
      case "aART":
        tags.albumArtist ??= textOf(body);
        break;
      case "©alb":
        tags.album ??= textOf(body);
        break;
      case "©day":
        tags.year ??= yearOf(textOf(body));
        break;
      case "©gen":
      case "gnre":
        tags.genre ??= genreOf(textOf(body));
        break;
      case "trkn":
      case "disk": {
        const data = ilstData(body);

        if (data && data.bytes.length >= 4) {
          const number = (data.bytes[2] << 8) | data.bytes[3];

          if (type === "trkn") tags.trackNumber ??= (number || undefined);
          else tags.discNumber ??= (number || undefined);
        }
        break;
      }
      case "covr": {
        const data = ilstData(body);

        if (data && data.bytes.length > 0 && data.bytes.length <= MAX_TAG_PICTURE_BYTES) {
          tags.picture ??= {
            bytes: data.bytes,
            type: data.flag === 14 ? "image/png" : "image/jpeg",
          };
        }
        break;
      }
      default:
        break;
    }
  });

  return tags;
};

export const readTags = (bytes: Uint8Array): Tags => {
  const head = bytes.subarray(0, TAG_READ_BYTES);

  try {
    const tags =
      readId3v2(head) ?? readFlac(head) ?? readOgg(head) ?? readMp4(head) ?? {};

    return withoutUndefined(tags);
  } catch {
    return {};
  }
};

export const tagsOfName = (name: string): Pick<Tags, "artist" | "title"> => {
  const stem = name.replace(/\.[^.]+$/, "").trim();
  const parts = stem.split(" - ");

  if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
    return { artist: parts[0].trim(), title: parts[1].trim() };
  }

  return { title: stem || name };
};
