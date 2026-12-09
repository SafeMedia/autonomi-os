import { bytesToBase64 } from "components/system/Library/covers";


const RT_ICON = 3;
const RT_GROUP_ICON = 14;
const DIRECTORY_BIT = 2 ** 31;
const ICO_HEADER = 6;
const ICO_ENTRY = 16;

type Section = { raw: number; rawSize: number; size: number; va: number };
type Entry = { id: number; isDirectory: boolean; offset: number };
type GroupEntry = {
  bitCount: number;
  colorCount: number;
  height: number;
  id: number;
  planes: number;
  width: number;
};

const readIcon = (bytes: Uint8Array): string | undefined => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (bytes.length < 0x40 || view.getUint16(0, true) !== 0x5a_4d) {
    return undefined;
  }

  const pe = view.getUint32(0x3c, true);

  if (pe + 24 > bytes.length || view.getUint32(pe, true) !== 0x45_50) {
    return undefined;
  }

  const sectionCount = view.getUint16(pe + 6, true);
  const optionalSize = view.getUint16(pe + 20, true);
  const optional = pe + 24;
  const magic = view.getUint16(optional, true);
  const directories = optional + (magic === 0x2_0b ? 112 : 96);
  const resourceRva = view.getUint32(directories + 2 * 8, true);

  if (!resourceRva) return undefined;

  const sections: Section[] = [];
  const firstSection = optional + optionalSize;

  for (let index = 0; index < sectionCount; index += 1) {
    const at = firstSection + index * 40;

    sections.push({
      raw: view.getUint32(at + 20, true),
      rawSize: view.getUint32(at + 16, true),
      size: view.getUint32(at + 8, true),
      va: view.getUint32(at + 12, true),
    });
  }

  const offsetOf = (rva: number): number | undefined => {
    const section = sections.find(
      ({ rawSize, size, va }) => rva >= va && rva < va + Math.max(size, rawSize)
    );

    return section ? rva - section.va + section.raw : undefined;
  };
  const root = offsetOf(resourceRva);

  if (root === undefined) return undefined;

  const entriesOf = (directory: number): Entry[] => {
    const count =
      view.getUint16(directory + 12, true) +
      view.getUint16(directory + 14, true);
    const entries: Entry[] = [];

    for (let index = 0; index < count; index += 1) {
      const at = directory + 16 + index * 8;
      const offset = view.getUint32(at + 4, true);

      entries.push({
        id: view.getUint32(at, true),
        isDirectory: offset >= DIRECTORY_BIT,
        offset: offset >= DIRECTORY_BIT ? offset - DIRECTORY_BIT : offset,
      });
    }

    return entries;
  };
  const resourceOf = (
    type: number,
    id?: number
  ): { at: number; size: number } | undefined => {
    const typeEntry = entriesOf(root).find(
      (entry) => entry.id === type && entry.isDirectory
    );

    if (!typeEntry) return undefined;

    const names = entriesOf(root + typeEntry.offset);
    const nameEntry =
      id === undefined
        ? names.find((entry) => entry.isDirectory)
        : names.find((entry) => entry.id === id && entry.isDirectory);

    if (!nameEntry) return undefined;

    const language = entriesOf(root + nameEntry.offset).find(
      (entry) => !entry.isDirectory
    );

    if (!language) return undefined;

    const dataEntry = root + language.offset;
    const at = offsetOf(view.getUint32(dataEntry, true));
    const size = view.getUint32(dataEntry + 4, true);

    return at === undefined || at + size > bytes.length
      ? undefined
      : { at, size };
  };
  const group = resourceOf(RT_GROUP_ICON);

  if (!group) return undefined;

  const count = view.getUint16(group.at + 4, true);
  const images: GroupEntry[] = [];

  for (let index = 0; index < count; index += 1) {
    const at = group.at + 6 + index * 14;

    if (at + 14 > group.at + group.size) break;
    images.push({
      bitCount: view.getUint16(at + 6, true),
      colorCount: bytes[at + 2],
      height: bytes[at + 1],
      id: view.getUint16(at + 12, true),
      planes: view.getUint16(at + 4, true),
      width: bytes[at],
    });
  }

  const widthOf = ({ width }: GroupEntry): number => width || 256;
  const chosen = [...images].sort(
    (one, other) =>
      Math.abs(widthOf(one) - 32) - Math.abs(widthOf(other) - 32) ||
      other.bitCount - one.bitCount
  )[0];

  if (!chosen) return undefined;

  const image = resourceOf(RT_ICON, chosen.id);

  if (!image) return undefined;

  const ico = new Uint8Array(ICO_HEADER + ICO_ENTRY + image.size);
  const icoView = new DataView(ico.buffer);

  icoView.setUint16(2, 1, true);
  icoView.setUint16(4, 1, true);
  ico[ICO_HEADER] = chosen.width;
  ico[ICO_HEADER + 1] = chosen.height;
  ico[ICO_HEADER + 2] = chosen.colorCount;
  icoView.setUint16(ICO_HEADER + 4, chosen.planes, true);
  icoView.setUint16(ICO_HEADER + 6, chosen.bitCount, true);
  icoView.setUint32(ICO_HEADER + 8, image.size, true);
  icoView.setUint32(ICO_HEADER + 12, ICO_HEADER + ICO_ENTRY, true);
  ico.set(
    bytes.subarray(image.at, image.at + image.size),
    ICO_HEADER + ICO_ENTRY
  );

  return `data:image/x-icon;base64,${bytesToBase64(ico)}`;
};

export const exeIcon = (bytes: Uint8Array): string | undefined => {
  try {
    return readIcon(bytes);
  } catch {
    return undefined;
  }
};
