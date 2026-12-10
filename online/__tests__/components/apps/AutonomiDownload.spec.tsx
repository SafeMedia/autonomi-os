import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import AutonomiDownload from "components/apps/AutonomiDownload";
import {
  ACTIVE_NAME_TEXT,
  ANT_NAME_TEXT,
  ANT_PICKER_TITLE,
  APP_DATA_FOLDER_TEXT,
  CANCELLED_TEXT,
  CHANGE_FOLDER_LABEL,
  CHOOSE_IN_OS_LABEL,
  COMPUTER_TEXT,
  COPY_SHARE_LINK_LABEL,
  DOWNLOAD_LABEL,
  FOLDER_PICKER_TITLE,
  FOLDER_TEXT,
  LINK_COPIED_TEXT,
  LINK_TEXT,
  NOT_ADDRESS_TEXT,
  NOT_ANT_TEXT,
  NOT_LINK_TEXT,
  notSavedText,
  OPEN_FOLDER_LABEL,
  PRIVATE_FILE_TEXT,
  PUBLIC_FILE_TEXT,
  SAVE_CANCELLED_TEXT,
  SLASH_NAME_TEXT,
  TYPED_TEXT,
} from "components/apps/AutonomiDownload/constants";
import {
  addressFieldOf,
  nameToSuggest,
  PRIVATE_NAME,
  savedInOsText,
  savedOnComputerText,
} from "components/apps/AutonomiDownload/functions";
import { type FilePickerOptions } from "components/system/Dialogs/FilePicker/types";
import type * as FilePickerHook from "components/system/Dialogs/FilePicker/useFilePicker";
import { getNotices } from "components/system/Notices/functions";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import type * as SessionContext from "contexts/session";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { encodeManifest, singleFileManifest } from "utils/apps/antManifest";
import { manifestLinkOf, shortAddress } from "utils/apps/autonomiLinks";
import type * as AutonomiSource from "utils/apps/autonomiSource";
import {
  autonomiDownloadError,
  isPrivateFileRef,
} from "utils/apps/autonomiSource";
import {
  loadSyncRecords,
  resetSyncRecords,
  setSyncStorage,
  syncRecordOf,
} from "utils/apps/fileSync";
import { type LaunchLink } from "utils/apps/protocol";
import { linkedAppPid, PUBLIC_OS_URL } from "utils/apps/shareLinks";
import type * as Connections from "utils/connections";
import { AUTONOMI_OFF_TEXT } from "utils/connections";
import { DOWNLOADS_FOLDER } from "utils/constants";
import type * as SaveToComputer from "utils/saveToComputer";
import type * as TextTypeModule from "utils/textType";


const DOCUMENTS = "/Users/Public/Documents";
const PICTURES = "/Users/Public/Pictures";
const ADDRESS = "0123456789abcdef".repeat(4);
const OTHER = "f".repeat(64);
const ID = "AutonomiDownload";
const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48,
  0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1,
]);
const PUBLIC_ANT = Buffer.from(
  encodeManifest(singleFileManifest("photo.png", PNG.length, ADDRESS))
);
const PRIVATE_ANT = Buffer.from(
  encodeManifest({
    entries: [
      {
        path: "secret.bin",
        size: PNG.length,
        source: { chunks: new Uint8Array(68), kind: "embedded" },
      },
    ],
  })
);

const mockOpen = jest.fn();
let mockProcess: {
  autonomiAddress?: string;
  autonomiFolder?: string;
  link?: LaunchLink;
  url?: string;
};
const mockFiles = new Map<string, Buffer>();
const mockFolders = new Set([DOCUMENTS, DOWNLOADS_FOLDER, PICTURES]);
const mockUpdateFolder = jest.fn(
  (_folder: string, _newFile?: string, _oldFile?: string) => Promise.resolve()
);
const mockMkdirRecursive = jest.fn((path: string) => {
  mockFolders.add(path);

  return Promise.resolve();
});
const mockWriteFile = jest.fn(
  (path: string, data: Buffer | string, overwrite = false) => {
    if (mockFiles.has(path) && !overwrite) {
      return Promise.reject(
        Object.assign(new Error("EEXIST"), { code: "EEXIST" })
      );
    }

    mockFiles.set(path, Buffer.from(data));

    return Promise.resolve(true);
  }
);
const mockStat = jest.fn((path: string) =>
  Promise.resolve({
    isDirectory: () => mockFolders.has(path),
    isFile: () => !mockFolders.has(path),
    mtimeMs: 1000,
    size: mockFiles.get(path)?.length ?? (mockFolders.has(path) ? 4096 : -1),
  })
);
// eslint-disable-next-line unicorn/no-null
const CANCELLED = null;
let mockPickAnswer: null | string[];
const mockPickFile = jest.fn<Promise<null | string[]>, [FilePickerOptions]>(
  () => Promise.resolve(mockPickAnswer)
);
const mockDownload = jest.fn<
  Promise<Uint8Array>,
  [AutonomiSource.AutonomiFileRef, AutonomiSource.AutonomiDownloadOptions?]
>((_file, options) => {
  options?.onProgress?.({ phase: "connecting" });
  options?.onProgress?.({ loaded: 12, phase: "downloading", total: 24 });

  return Promise.resolve(PNG);
});
const mockSaveToComputer = jest.fn((contents: Buffer, name?: string) =>
  jest
    .requireActual<typeof SaveToComputer>("utils/saveToComputer")
    .saveToComputer(contents, name)
);
const mockWriteText = jest.fn((_text: string) => Promise.resolve());
let mockAutonomiAllowed: boolean;

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    mockProcess as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({ open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      exists: (path: string) =>
        Promise.resolve(mockFiles.has(path) || mockFolders.has(path)),
      mkdirRecursive: mockMkdirRecursive,
      readFile: (path: string) =>
        Promise.resolve(mockFiles.get(path) ?? Buffer.from("")),
      stat: mockStat,
      updateFolder: mockUpdateFolder,
      writeFile: mockWriteFile,
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => ID,
}));
jest.mock<Partial<typeof FilePickerHook>>(
  "components/system/Dialogs/FilePicker/useFilePicker",
  () => ({
    __esModule: true,
    default: () => mockPickFile,
  })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: () => <img alt="" />,
}));
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (
    file: AutonomiSource.AutonomiFileRef,
    options?: AutonomiSource.AutonomiDownloadOptions
  ) => mockDownload(file, options),
}));
jest.mock<Partial<typeof SaveToComputer>>("utils/saveToComputer", () => ({
  ...jest.requireActual<typeof SaveToComputer>("utils/saveToComputer"),
  saveToComputer: (contents: Buffer, name?: string) =>
    mockSaveToComputer(contents, name),
}));
jest.mock<Partial<typeof TextTypeModule>>("utils/textType", () => ({
  textTypeOf: () => Promise.resolve(undefined),
}));
jest.mock<Partial<typeof Connections>>("utils/connections", () => ({
  ...jest.requireActual<typeof Connections>("utils/connections"),
  autonomiAllowed: () => mockAutonomiAllowed,
}));

let container: HTMLDivElement;
let root: Root;

const flush = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};
const mount = async (): Promise<void> => {
  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <AutonomiDownload id={ID} />
      </ThemeProvider>
    );
  });
  await flush();
};
const addressField = (): HTMLInputElement =>
  container.querySelector("input[name=address]") as HTMLInputElement;
const nameField = (): HTMLInputElement =>
  container.querySelector("dd > input[type=text]") as HTMLInputElement;
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll("button")].find(
    (each) => each.textContent === label
  );
const chosen = (): string | undefined =>
  container.querySelector(".chosen")?.textContent ?? undefined;
const status = (): string =>
  container.querySelector(".status")?.textContent ?? "";
const alerts = (): string[] =>
  [...container.querySelectorAll("[role=alert]")].map(
    (each) => each.textContent ?? ""
  );
const type = async (field: HTMLInputElement, text: string): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await flush();
};
const click = async (label: string): Promise<void> => {
  const target = button(label);

  if (!target) throw new Error(`No button ${label}`);

  act(() => target.click());
  await flush();
};
const choose = async (label: string): Promise<void> => {
  const radio = [...container.querySelectorAll("label")].find(
    (each) => each.textContent === label
  );

  if (!radio) throw new Error(`No choice ${label}`);

  act(() => radio.click());
  await flush();
};
const dropOn = async ({
  files = [],
  folder = false,
  json = "",
  text = "",
}: {
  files?: File[];
  folder?: boolean;
  json?: string;
  text?: string;
}): Promise<void> => {
  const zone = container.querySelector(".drop-zone");
  const event = new Event("drop", { bubbles: true, cancelable: true });

  Object.defineProperty(event, "dataTransfer", {
    value: {
      dropEffect: "",
      files,
      getData: (kind: string) =>
        kind === "application/json" ? json : kind === "text/plain" ? text : "",
      items: files.map((file) => ({
        getAsFile: () => file,
        kind: "file",
        webkitGetAsEntry: () => ({ isDirectory: folder }),
      })),
    },
  });
  act(() => {
    zone?.dispatchEvent(event);
  });
  await flush();
};
const antFile = (name: string, bytes: Buffer): File =>
  new File([new Uint8Array(bytes)], name, { type: "application/octet-stream" });

let browserDownloads: string[];
let chosenFile: { closed: boolean; data: unknown[] };
const givePicker = (answer?: () => Promise<FileSystemFileHandle>): void => {
  Object.defineProperty(window, "showSaveFilePicker", {
    configurable: true,
    value: answer,
    writable: true,
  });
};
const chosenHandle = (name: string, writeFails?: Error): FileSystemFileHandle =>
  ({
    createWritable: () =>
      Promise.resolve({
        abort: () => Promise.resolve(),
        close: () => {
          chosenFile.closed = true;

          return Promise.resolve();
        },
        write: (data: unknown) => {
          if (writeFails) return Promise.reject(writeFails);

          chosenFile.data.push(data);

          return Promise.resolve();
        },
      }),
    name,
  }) as unknown as FileSystemFileHandle;

describe("the Download from Autonomi window, and what it works out", () => {
  beforeAll(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: mockWriteText },
    });
    Object.assign(URL, {
      createObjectURL: () => "blob:the-file",
      revokeObjectURL: () => {
        // empty
      },
    });
    if (!("arrayBuffer" in Blob.prototype)) {
      Object.defineProperty(Blob.prototype, "arrayBuffer", {
        configurable: true,
        value(this: Blob) {
          return new Promise((resolve, reject) => {
            const reader = new FileReader();

            reader.addEventListener("error", () =>
              reject(reader.error ?? new Error("The file could not be read"))
            );
            reader.addEventListener("load", () => resolve(reader.result));
            // eslint-disable-next-line unicorn/prefer-blob-reading-methods
            reader.readAsArrayBuffer(this);
          });
        },
      });
    }
  });

  beforeEach(async () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockProcess = {};
    mockFiles.clear();
    mockPickAnswer = CANCELLED;
    mockAutonomiAllowed = true;
    browserDownloads = [];
    chosenFile = { closed: false, data: [] };
    jest.clearAllMocks();
    jest
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function clicked(this: HTMLAnchorElement) {
        browserDownloads.push(this.download);
      });
    mockDownload.mockImplementation((_file, options) => {
      options?.onProgress?.({ phase: "connecting" });
      options?.onProgress?.({ loaded: 12, phase: "downloading", total: 24 });

      return Promise.resolve(PNG);
    });
    setSyncStorage({
      exists: (path) =>
        Promise.resolve(mockFiles.has(path) || mockFolders.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) => {
        const bytes = mockFiles.get(path);

        return bytes ? Promise.resolve(bytes) : Promise.reject(new Error(path));
      },
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        mockFiles.set(path, Buffer.from(data));

        return Promise.resolve(true);
      },
    });
    await loadSyncRecords();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    resetSyncRecords();
    givePicker();
    jest.restoreAllMocks();
  });

  describe("the Download from Autonomi window", () => {
    it("is a window of 500 by 620 with its own icon, which the folder menus and a link to the OS (app=download) open", () => {
      expect(processDirectory.AutonomiDownload).toMatchObject({
        defaultSize: { height: 620, width: 500 },
        icon: "/System/Icons/autonomi_download.webp",
        opensAutonomiAddress: true,
        title: "Download from Autonomi",
      });
      expect(processDirectory.AutonomiDownload.dialogProcess).toBeUndefined();
      expect(linkedAppPid("download", processDirectory)).toBe(ID);
    });

    it("takes an address typed, a share link with the name it gives the file, and refuses other text at Download", async () => {
      await mount();
      await type(addressField(), ` ${ADDRESS} `);

      expect(
        [shortAddress(ADDRESS), PUBLIC_FILE_TEXT, TYPED_TEXT].every((text) =>
          chosen()?.includes(text)
        )
      ).toBe(true);

      await type(
        addressField(),
        `${PUBLIC_OS_URL}?app=download&address=${OTHER}&rename=photo.png`
      );

      expect([
        nameField().value,
        (container.querySelector(".chosen .address") as HTMLInputElement).value,
      ]).toStrictEqual(["photo.png", OTHER]);

      await type(addressField(), "not an address");

      expect(chosen()).toBeUndefined();

      await click(DOWNLOAD_LABEL);

      expect([alerts(), mockDownload.mock.calls.length]).toStrictEqual([
        [NOT_ADDRESS_TEXT],
        0,
      ]);
    });

    it("takes a private link pasted in the field: the file it carries, by its key, under its name", async () => {
      await mount();
      await type(
        addressField(),
        ` ${manifestLinkOf(new Uint8Array(PRIVATE_ANT))} `
      );

      expect([
        nameField().value,
        chosen()?.includes(PRIVATE_FILE_TEXT),
        chosen()?.includes(TYPED_TEXT),
      ]).toStrictEqual(["secret.bin", true, true]);

      await click(DOWNLOAD_LABEL);

      const [[ref]] = mockDownload.mock.calls;

      expect([
        isPrivateFileRef(ref),
        mockFiles.get(`${DOWNLOADS_FOLDER}/secret.bin`),
      ]).toStrictEqual([true, Buffer.from(PNG)]);
    });

    it("says a private link cut short could not be read, and lets go of the file a link chose before", async () => {
      await mount();
      await type(addressField(), manifestLinkOf(new Uint8Array(PRIVATE_ANT)));
      await type(addressField(), "ant://manifest/AQIDB");

      expect([
        chosen(),
        alerts(),
        addressField().getAttribute("aria-invalid"),
      ]).toStrictEqual([undefined, [NOT_LINK_TEXT], "true"]);
    });

    it("opened by a link to the OS, starts at the file it names, under the name the link gives it", async () => {
      mockProcess = {
        autonomiAddress: ADDRESS,
        link: { address: ADDRESS, rename: "photo.png" },
      };
      await mount();

      expect(addressField().value).toBe(ADDRESS);
      expect(nameField().value).toBe("photo.png");
      expect(chosen()).toContain(LINK_TEXT);
    });

    it("downloads into the folder it was opened for, under the name given, telling how far it is, and saves it with its sync record, with Open folder", async () => {
      mockProcess = { autonomiFolder: DOCUMENTS };
      await mount();
      await type(addressField(), ADDRESS);
      await type(nameField(), "picture.png");

      expect(container.textContent).toContain(DOCUMENTS);

      await click(DOWNLOAD_LABEL);

      const path = `${DOCUMENTS}/picture.png`;

      const [[ref, options]] = mockDownload.mock.calls;

      expect([ref, options?.signal instanceof AbortSignal]).toStrictEqual([
        ADDRESS,
        true,
      ]);
      expect([mockFiles.get(path), syncRecordOf(path)?.address]).toStrictEqual([
        Buffer.from(PNG),
        ADDRESS,
      ]);
      expect(status()).toBe(
        `${savedInOsText("picture.png", DOCUMENTS, PNG.length)} ${OPEN_FOLDER_LABEL}`
      );

      await click(OPEN_FOLDER_LABEL);

      expect([mockUpdateFolder.mock.calls, mockOpen.mock.calls]).toStrictEqual([
        [[DOCUMENTS, "picture.png"]],
        [["FileExplorer", { url: DOCUMENTS }]],
      ]);
    });

    it("names a file no one named by the start of its address and its type, in Downloads, never over a file", async () => {
      mockFiles.set(
        `${DOWNLOADS_FOLDER}/0123456789ab.png`,
        Buffer.from("taken")
      );
      await mount();
      await type(addressField(), ADDRESS);
      await click(DOWNLOAD_LABEL);

      expect(
        mockFiles.get(`${DOWNLOADS_FOLDER}/0123456789ab (1).png`)
      ).toStrictEqual(Buffer.from(PNG));
      expect(
        mockFiles.get(`${DOWNLOADS_FOLDER}/0123456789ab.png`)
      ).toStrictEqual(Buffer.from("taken"));
      expect(status()).toContain(
        savedInOsText("0123456789ab (1).png", DOWNLOADS_FOLDER, PNG.length)
      );
    });

    it("makes the folder first when it is not there yet, as a fresh OS has no Downloads folder", async () => {
      mockFolders.delete(DOWNLOADS_FOLDER);
      await mount();
      await type(addressField(), ADDRESS);
      await click(DOWNLOAD_LABEL);

      expect(mockMkdirRecursive).toHaveBeenCalledWith(DOWNLOADS_FOLDER);
      expect(
        mockFiles.get(`${DOWNLOADS_FOLDER}/0123456789ab.png`)
      ).toStrictEqual(Buffer.from(PNG));
      mockFolders.add(DOWNLOADS_FOLDER);
    });

    it("hands the file to the browser when This computer is chosen, as a download where it has no save dialog", async () => {
      await mount();
      await type(addressField(), ADDRESS);
      await choose("This computer");
      await click(DOWNLOAD_LABEL);

      expect(mockSaveToComputer).toHaveBeenCalledWith(
        Buffer.from(PNG),
        "0123456789ab.png"
      );
      expect(mockWriteFile).not.toHaveBeenCalled();
      expect(browserDownloads).toStrictEqual(["0123456789ab.png"]);
      expect(status()).toBe(
        savedOnComputerText("0123456789ab.png", PNG.length)
      );
    });

    it("saves the file where the user chose in the browser's save dialog, under the name chosen there", async () => {
      givePicker(() => Promise.resolve(chosenHandle("chosen.png")));
      await mount();
      await type(addressField(), ADDRESS);
      await choose("This computer");
      await click(DOWNLOAD_LABEL);

      expect([chosenFile, browserDownloads]).toStrictEqual([
        { closed: true, data: [Buffer.from(PNG)] },
        [],
      ]);
      expect(status()).toBe(
        savedOnComputerText("chosen.png", PNG.length, "chosen")
      );
      expect(status()).toBe(
        `Saved chosen.png (${PNG.length} bytes) on this computer, where you chose.`
      );
    });

    it("hands the file to the browser's downloads when its save dialog will not open so long after the click (SecurityError), and says why", async () => {
      givePicker(() =>
        Promise.reject(
          new DOMException(
            "Must be handling a user gesture to show a file picker.",
            "SecurityError"
          )
        )
      );
      await mount();
      await type(addressField(), ADDRESS);
      await choose("This computer");
      await click(DOWNLOAD_LABEL);

      expect(browserDownloads).toStrictEqual(["0123456789ab.png"]);
      expect(status()).toBe(
        savedOnComputerText("0123456789ab.png", PNG.length, "late")
      );
      expect(status()).toContain(
        "to the browser's downloads: its save dialog opens only right after a click"
      );
    });

    it("says that the browser's save dialog was cancelled (AbortError), or why the file chosen was not written, and hands nothing to the downloads", async () => {
      givePicker(() =>
        Promise.reject(
          new DOMException("The user aborted a request.", "AbortError")
        )
      );
      await mount();
      await type(addressField(), ADDRESS);
      await choose("This computer");
      await click(DOWNLOAD_LABEL);

      expect([alerts(), browserDownloads]).toStrictEqual([
        [SAVE_CANCELLED_TEXT],
        [],
      ]);

      const full = new DOMException("The disk is full.", "QuotaExceededError");

      givePicker(() => Promise.resolve(chosenHandle("chosen.png", full)));
      await click(DOWNLOAD_LABEL);

      expect([alerts(), browserDownloads, chosenFile.closed]).toStrictEqual([
        [notSavedText(full)],
        [],
        false,
      ]);
      expect(mockWriteFile).not.toHaveBeenCalled();
    });

    it("takes an Autonomi file dropped from this computer, a public file by its address or a private one by its key, and refuses other files and folders", async () => {
      await mount();
      await dropOn({ files: [antFile("photo.png.ant", PUBLIC_ANT)] });

      expect(nameField().value).toBe("photo.png");
      expect(chosen()).toContain(`${COMPUTER_TEXT}: photo.png.ant`);

      await dropOn({ files: [antFile("secret.bin.ant", PRIVATE_ANT)] });

      expect([
        nameField().value,
        chosen()?.includes(PRIVATE_FILE_TEXT),
        button(COPY_SHARE_LINK_LABEL),
      ]).toStrictEqual(["secret.bin", true, undefined]);

      await click(DOWNLOAD_LABEL);

      const [[ref]] = mockDownload.mock.calls;
      const saved = `${DOWNLOADS_FOLDER}/secret.bin`;

      expect([
        isPrivateFileRef(ref),
        mockFiles.get(saved),
        syncRecordOf(saved)?.dataMap !== undefined,
      ]).toStrictEqual([true, Buffer.from(PNG), true]);

      await dropOn({ files: [new File(["notes"], "notes.txt")] });
      const refusedFile = alerts();

      await dropOn({ files: [new File([], "Holiday")], folder: true });

      expect([refusedFile, alerts()]).toStrictEqual([
        [NOT_ANT_TEXT],
        [FOLDER_TEXT],
      ]);
    });

    it("takes an Autonomi file of the OS dropped by its path, or chosen in the picker, which starts in the folder", async () => {
      mockProcess = { autonomiFolder: DOCUMENTS };
      mockFiles.set(`${DOCUMENTS}/photo.png.ant`, PUBLIC_ANT);
      mockFiles.set(`${DOCUMENTS}/notes.txt`, Buffer.from("notes"));
      await mount();
      await dropOn({ json: JSON.stringify([`${DOCUMENTS}/notes.txt`]) });

      expect(alerts()).toStrictEqual([NOT_ANT_TEXT]);

      mockPickAnswer = [`${DOCUMENTS}/photo.png.ant`];
      await click(CHOOSE_IN_OS_LABEL);

      expect(mockPickFile).toHaveBeenCalledWith({
        directory: DOCUMENTS,
        mode: "open",
        title: ANT_PICKER_TITLE,
        types: [".ant"],
      });
      expect(chosen()).toContain(`${DOCUMENTS}/photo.png.ant`);
      expect(nameField().value).toBe("photo.png");
      expect(addressField().value).toBe("");
    });

    it("copies a share link to this window at a public file, under the name given", async () => {
      await mount();
      await type(addressField(), ADDRESS);
      await type(nameField(), "photo.png");
      await click(COPY_SHARE_LINK_LABEL);

      expect(mockWriteText).toHaveBeenCalledWith(
        `${PUBLIC_OS_URL}?app=download&address=${ADDRESS}&rename=photo.png`
      );
      expect(button(LINK_COPIED_TEXT)).toBeDefined();
    });

    it("says why when the download fails, and that it was cancelled when Cancel was pressed", async () => {
      mockDownload.mockRejectedValueOnce(autonomiDownloadError("not-found"));
      await mount();
      await type(addressField(), ADDRESS);
      await click(DOWNLOAD_LABEL);

      expect(alerts()).toStrictEqual(["Not found on the Autonomi network."]);

      mockDownload.mockImplementationOnce(
        (_file, options) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener("abort", () =>
              reject(options.signal?.reason as Error)
            );
          })
      );
      await click(DOWNLOAD_LABEL);

      expect(container.querySelector("progress")).toBeNull();
      expect(status()).toContain("Cancel");

      await click("Cancel");

      expect(alerts()).toStrictEqual([CANCELLED_TEXT]);
      expect(mockWriteFile).not.toHaveBeenCalled();
    });

    it("says that the network is off, as Connections keep it, and downloads nothing", async () => {
      mockAutonomiAllowed = false;
      await mount();
      await type(addressField(), ADDRESS);
      await click(DOWNLOAD_LABEL);

      expect(getNotices().map(({ text }) => text)).toContain(AUTONOMI_OFF_TEXT);
      expect(mockDownload).not.toHaveBeenCalled();
    });

    it("refuses a name with a slash, and for the OS a name it would act on, which the browser may have", async () => {
      await mount();
      await type(addressField(), ADDRESS);
      await type(nameField(), "a/b.png");

      expect([alerts(), button(DOWNLOAD_LABEL)?.disabled]).toStrictEqual([
        [SLASH_NAME_TEXT],
        true,
      ]);

      await type(nameField(), "photo.ant");

      expect(alerts()).toStrictEqual([ANT_NAME_TEXT]);

      await type(nameField(), "site.url");

      expect(alerts()).toStrictEqual([ACTIVE_NAME_TEXT]);

      await choose("This computer");

      expect([alerts(), button(DOWNLOAD_LABEL)?.disabled]).toStrictEqual([
        [],
        false,
      ]);
    });

    it("changes the folder a file is saved in through the picker, never to the OS's own", async () => {
      await mount();
      await type(addressField(), ADDRESS);
      mockPickAnswer = [PICTURES];
      await click(CHANGE_FOLDER_LABEL);

      expect(mockPickFile).toHaveBeenCalledWith({
        directory: DOWNLOADS_FOLDER,
        mode: "folder",
        title: FOLDER_PICKER_TITLE,
      });
      expect(container.querySelector(".folder .path")?.textContent).toBe(
        PICTURES
      );

      mockPickAnswer = ["/Users/Public/AppData/Keep"];
      await click(CHANGE_FOLDER_LABEL);

      expect(alerts()).toStrictEqual([APP_DATA_FOLDER_TEXT]);
      expect(container.querySelector(".folder .path")?.textContent).toBe(
        PICTURES
      );
    });
  });

  describe("what the window works out", () => {
    it("reads an address, an autonomi:// link or a share link from the field, and nothing else", () => {
      expect(addressFieldOf(` 0x${ADDRESS} `)).toStrictEqual({
        address: ADDRESS,
      });
      expect(addressFieldOf(`ant://${ADDRESS}`)).toStrictEqual({
        address: ADDRESS,
      });
      expect(
        addressFieldOf(
          `https://safemedia.com/autonomi-os/?app=download&address=${ADDRESS}&rename=a.txt`
        )
      ).toStrictEqual({ address: ADDRESS, name: "a.txt" });
      expect([
        addressFieldOf("https://safemedia.com/autonomi-os/"),
        addressFieldOf(""),
        addressFieldOf("abc"),
      ]).toStrictEqual([undefined, undefined, undefined]);
    });

    it("names a file no one named: by its own name where the OS knows it, else by its address or, private, as a private file, with its type", async () => {
      await expect(
        nameToSuggest({ address: ADDRESS }, PNG, "mine")
      ).resolves.toBe("mine.png");
      await expect(
        nameToSuggest({ address: ADDRESS }, PNG, "mine.jpg")
      ).resolves.toBe("mine.jpg");
      await expect(nameToSuggest({ address: ADDRESS }, PNG)).resolves.toBe(
        "0123456789ab.png"
      );
      await expect(
        nameToSuggest({ dataMap: "AA==" }, new Uint8Array(4))
      ).resolves.toBe(PRIVATE_NAME);
    });
  });
});
