import {
  computerFileName,
  notSavedOnComputerText,
  saveToComputer,
} from "utils/saveToComputer";


const BYTES = Buffer.from("the file's bytes");

let downloads: { href: string; name: string }[];
let written: { aborted: boolean; closed: boolean; data: unknown[] };
let pickerAnswer: () => Promise<FileSystemFileHandle>;
let writeFails: Error | undefined;
const picker = jest.fn<Promise<FileSystemFileHandle>, [unknown]>(() =>
  pickerAnswer()
);

const handleNamed = (name: string): FileSystemFileHandle =>
  ({
    createWritable: () =>
      Promise.resolve({
        abort: () => {
          written.aborted = true;

          return Promise.resolve();
        },
        close: () => {
          written.closed = true;

          return Promise.resolve();
        },
        write: (data: unknown) => {
          if (writeFails) return Promise.reject(writeFails);

          written.data.push(data);

          return Promise.resolve();
        },
      }),
    name,
  }) as unknown as FileSystemFileHandle;
const refusal = (name: string, message: string): DOMException =>
  new DOMException(message, name);
const setClickCounts = (active?: boolean): void => {
  Object.defineProperty(navigator, "userActivation", {
    configurable: true,
    value: active === undefined ? undefined : { isActive: active },
  });
};
const setPicker = (has: boolean): void => {
  Object.defineProperty(window, "showSaveFilePicker", {
    configurable: true,
    value: has ? picker : undefined,
    writable: true,
  });
};

describe("saving a file on this computer", () => {
  beforeAll(() => {
    Object.assign(URL, {
      createObjectURL: () => "blob:the-file",
      revokeObjectURL: () => {
        // empty
      },
    });
  });

  beforeEach(() => {
    downloads = [];
    written = { aborted: false, closed: false, data: [] };
    writeFails = undefined;
    picker.mockClear();
    pickerAnswer = () => Promise.resolve(handleNamed("chosen.txt"));
    jest
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function click(this: HTMLAnchorElement) {
        downloads.push({ href: this.href, name: this.download });
      });
    setClickCounts(true);
    setPicker(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    setClickCounts();
    setPicker(false);
  });

  it("writes the file where the user chose in the browser's save dialog, under the name chosen there", async () => {
    await expect(saveToComputer(BYTES, "notes.txt")).resolves.toStrictEqual({
      how: "chosen",
      name: "chosen.txt",
    });
    expect(picker).toHaveBeenCalledWith({
      id: "SaveFilePicker",
      startIn: "desktop",
      suggestedName: "notes.txt",
    });
    expect([written.data, written.closed, downloads]).toStrictEqual([
      [BYTES],
      true,
      [],
    ]);
  });

  it("hands the file to the browser's downloads when the click is too old for the dialog, without asking it", async () => {
    setClickCounts(false);

    await expect(saveToComputer(BYTES, "notes.txt")).resolves.toStrictEqual({
      how: "downloaded",
      late: true,
      name: "notes.txt",
    });
    expect(picker).not.toHaveBeenCalled();
    expect(downloads).toStrictEqual([
      { href: "blob:the-file", name: "notes.txt" },
    ]);
  });

  it("hands the file to the browser's downloads when the dialog refuses to open for lack of a click (SecurityError), where the browser does not tell", async () => {
    setClickCounts();
    pickerAnswer = () =>
      Promise.reject(
        refusal(
          "SecurityError",
          "Must be handling a user gesture to show a file picker."
        )
      );

    await expect(saveToComputer(BYTES, "big.zip")).resolves.toStrictEqual({
      how: "downloaded",
      late: true,
      name: "big.zip",
    });
    expect(picker).toHaveBeenCalledTimes(1);
    expect(downloads).toStrictEqual([
      { href: "blob:the-file", name: "big.zip" },
    ]);
  });

  it("saves nothing when the user cancels the dialog (AbortError), and says so", async () => {
    pickerAnswer = () =>
      Promise.reject(refusal("AbortError", "The user aborted a request."));

    await expect(saveToComputer(BYTES, "notes.txt")).resolves.toStrictEqual({
      how: "cancelled",
    });
    expect([downloads, written.data]).toStrictEqual([[], []]);
  });

  it("hands the file to the browser's downloads when the dialog refuses its name, which is not late", async () => {
    pickerAnswer = () => Promise.reject(new TypeError("Name is not allowed."));

    await expect(saveToComputer(BYTES, "notes.txt")).resolves.toStrictEqual({
      how: "downloaded",
      name: "notes.txt",
    });
    expect(downloads).toHaveLength(1);
  });

  it("rejects when the file chosen cannot be written, giving the file up, and hands nothing to the downloads", async () => {
    writeFails = refusal("QuotaExceededError", "The disk is full.");

    await expect(saveToComputer(BYTES, "notes.txt")).rejects.toBe(writeFails);
    expect([written.aborted, written.closed, downloads]).toStrictEqual([
      true,
      false,
      [],
    ]);
  });

  it("hands the file to the downloads where the browser has no save dialog, and a shortcut always, as the dialog refuses its extension", async () => {
    await expect(saveToComputer(BYTES, "site.url")).resolves.toStrictEqual({
      how: "downloaded",
      name: "site.url",
    });

    setPicker(false);

    await expect(saveToComputer(BYTES, "notes.txt")).resolves.toStrictEqual({
      how: "downloaded",
      name: "notes.txt",
    });
    expect([picker.mock.calls.length, downloads.length]).toStrictEqual([0, 2]);
  });

  it("names a folder's or several files' zip, and says why a file was not saved", () => {
    expect([
      computerFileName("Holiday"),
      computerFileName(),
      computerFileName("photo.png"),
    ]).toStrictEqual(["Holiday.zip", "download.zip", "photo.png"]);
    expect([
      notSavedOnComputerText(
        refusal("QuotaExceededError", "The disk is full.")
      ),
      notSavedOnComputerText(new Error("Error: failed.")),
      notSavedOnComputerText(undefined),
    ]).toStrictEqual([
      "Not saved on this computer: The disk is full.",
      "Not saved on this computer: failed.",
      "Not saved on this computer.",
    ]);
  });
});
