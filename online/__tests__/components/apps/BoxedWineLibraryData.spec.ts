import { exeIcon } from "components/apps/BoxedWine/exeIcon";
import { BOXEDWINE_LIBRARY } from "components/apps/BoxedWine/library";
import { itemFileName, systemOfFile } from "components/system/Library/items";


const ADDRESS =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const DIRECTORY_BIT = 2 ** 31;
const SECTION_RVA = 0x10_00;
const SECTION_AT = 0x2_00;
const IMAGE_AT = 0xc0;
const IMAGE_SIZE = 48;

const programWithIcon = (): Uint8Array => {
  const file = new Uint8Array(SECTION_AT + 0x1_00);
  const view = new DataView(file.buffer);
  const pe = 64;
  const optional = pe + 24;
  const section = optional + 224;

  view.setUint16(0, 0x5a_4d, true);
  view.setUint32(0x3c, pe, true);
  view.setUint32(pe, 0x45_50, true);
  view.setUint16(pe + 6, 1, true);
  view.setUint16(pe + 20, 224, true);
  view.setUint16(optional, 0x1_0b, true);
  view.setUint32(optional + 96 + 2 * 8, SECTION_RVA, true);
  view.setUint32(optional + 96 + 2 * 8 + 4, 0x1_00, true);
  view.setUint32(section + 8, 0x1_00, true);
  view.setUint32(section + 12, SECTION_RVA, true);
  view.setUint32(section + 16, 0x1_00, true);
  view.setUint32(section + 20, SECTION_AT, true);

  const resource = (at: number, value: number): void =>
    view.setUint32(SECTION_AT + at, value, true);
  const directory = (at: number, entries: [number, number][]): void => {
    view.setUint16(SECTION_AT + at + 14, entries.length, true);
    entries.forEach(([id, offset], index) => {
      resource(at + 16 + index * 8, id);
      resource(at + 16 + index * 8 + 4, offset);
    });
  };

  directory(0x00, [
    [3, DIRECTORY_BIT + 0x20],
    [14, DIRECTORY_BIT + 0x60],
  ]);
  directory(0x20, [[1, DIRECTORY_BIT + 0x38]]);
  directory(0x38, [[0x4_09, 0x50]]);
  resource(0x50, SECTION_RVA + IMAGE_AT);
  resource(0x54, IMAGE_SIZE);
  directory(0x60, [[1, DIRECTORY_BIT + 0x78]]);
  directory(0x78, [[0x4_09, 0x90]]);
  resource(0x90, SECTION_RVA + 0xa0);
  resource(0x94, 20);
  view.setUint16(SECTION_AT + 0xa0 + 2, 1, true);
  view.setUint16(SECTION_AT + 0xa0 + 4, 1, true);
  file[SECTION_AT + 0xa6] = 32;
  file[SECTION_AT + 0xa7] = 32;
  view.setUint16(SECTION_AT + 0xa6 + 4, 1, true);
  view.setUint16(SECTION_AT + 0xa6 + 6, 32, true);
  view.setUint32(SECTION_AT + 0xa6 + 8, IMAGE_SIZE, true);
  view.setUint16(SECTION_AT + 0xa6 + 12, 1, true);
  for (let index = 0; index < IMAGE_SIZE; index += 1) {
    file[SECTION_AT + IMAGE_AT + index] = 100 + index;
  }

  return file;
};

describe("the BoxedWine library as data", () => {
  it("runs one .exe or a zip of a program's folder, named by their kinds", () => {
    expect([
      systemOfFile(BOXEDWINE_LIBRARY, "Notepad.EXE"),
      systemOfFile(BOXEDWINE_LIBRARY, "office.zip"),
      systemOfFile(BOXEDWINE_LIBRARY, "readme.txt"),
    ]).toStrictEqual(["Windows program", "Zipped program", undefined]);
  });

  it("saves a program from a catalog under its title, as a zip unless its type or kind says .exe", () => {
    expect([
      itemFileName(BOXEDWINE_LIBRARY, {
        source: { address: ADDRESS },
        title: "Paint Shop",
      }),
      itemFileName(BOXEDWINE_LIBRARY, {
        contentType: "application/zip",
        source: { address: ADDRESS },
        system: "win32",
        title: "Office",
      }),
      itemFileName(BOXEDWINE_LIBRARY, {
        source: { address: ADDRESS },
        system: "Windows program",
        title: "Notepad",
      }),
    ]).toStrictEqual(["Paint Shop.zip", "Office.zip", "Notepad.exe"]);
  });

  it("reads a program's icon out of its resources, as an ICO data URL holding the group's image", () => {
    const icon = exeIcon(programWithIcon());

    expect(icon?.startsWith("data:image/x-icon;base64,")).toBe(true);

    const ico = Uint8Array.from(
      Buffer.from(
        icon?.slice("data:image/x-icon;base64,".length) ?? "",
        "base64"
      )
    );
    const view = new DataView(ico.buffer);

    expect([
      view.getUint16(2, true),
      view.getUint16(4, true),
      ico[6],
      view.getUint16(12, true),
      view.getUint32(14, true),
      view.getUint32(18, true),
    ]).toStrictEqual([1, 1, 32, 32, IMAGE_SIZE, 22]);
    expect([...ico.subarray(22)]).toStrictEqual(
      Array.from({ length: IMAGE_SIZE }, (_, index) => 100 + index)
    );
  });

  it("gives no icon for what is no 32-bit program, or has no icon", () => {
    const noResources = programWithIcon();

    new DataView(noResources.buffer).setUint32(64 + 24 + 96 + 16, 0, true);

    expect([
      exeIcon(new Uint8Array(100)),
      exeIcon(Uint8Array.from(Buffer.from("MZ not a program at all"))),
      exeIcon(noResources),
    ]).toStrictEqual([undefined, undefined, undefined]);
  });
});
