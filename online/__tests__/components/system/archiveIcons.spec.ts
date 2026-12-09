import {
  getProcessByFileExtension,
  getTypeIcon,
} from "components/system/Files/FileEntry/functions";


const ZIP_ICON = "/System/Icons/compressed.webp";

describe("archives", () => {
  it.each([
    [".zip"],
    [".tar"],
    [".gz"],
    [".tgz"],
    [".7z"],
    [".rar"],
    [".bz2"],
    [".xz"],
    [".zipx"],
  ])("show a zip's icon: %s", (extension) => {
    expect(getTypeIcon(extension)).toBe(ZIP_ICON);
  });

  it("open as a folder when a .zip, and in no app when the OS cannot open one so", () => {
    expect([
      getProcessByFileExtension(".zip"),
      getProcessByFileExtension(".gz"),
      getProcessByFileExtension(".tar"),
      getProcessByFileExtension(".7z"),
    ]).toStrictEqual(["FileExplorer", "", "", ""]);
  });
});
