import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import Properties from "components/system/Dialogs/Properties";
import {
  NOT_ONE_FILE_TEXT,
  NOT_VALID_TEXT,
} from "components/system/Files/FileEntry/autonomiFileActions";
import type * as UseTitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import {
  encodeManifest,
  MAX_MANIFEST_BYTES,
  singleFileManifest,
} from "utils/apps/antManifest";
import {
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
} from "utils/apps/fileSync";
import {
  AUTONOMI_BADGE_ICON,
  DEFAULT_LOCALE,
  DESKTOP_PATH,
  PHOTO_ICON,
} from "utils/constants";


const PHOTO_ANT = `${DESKTOP_PATH}/holiday.jpg.ant`;
const ADDRESS = "ab".repeat(32);

let mockUrl: string;
const mockFiles = new Map<string, Uint8Array>();
const mockRename = jest.fn((_from: string, _to: string) =>
  Promise.resolve(true)
);
const mockPrependFileToTitle = jest.fn();

const mockSize = { bytes: 100 };
const mockReadFile = jest.fn((path: string) =>
  Promise.resolve(Buffer.from(mockFiles.get(path) ?? new Uint8Array()))
);
const mockFsActions = {
  readdir: () => Promise.resolve([]),
  readFile: mockReadFile,
  rename: mockRename,
  stat: () =>
    Promise.resolve({
      atime: new Date(0),
      ctime: new Date(0),
      isDirectory: () => false,
      mtimeMs: 0,
      size: mockSize.bytes,
    }),
  updateFolder: () => Promise.resolve(),
};
const mockFs = {};
const mockRootFs = { mntMap: {}, mountList: [] };

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    ({ url: mockUrl }) as unknown as ReturnType<
      typeof ProcessContext.useProcess
    >,
  useProcessesActions: () =>
    ({
      closeWithTransition: jest.fn(),
      icon: jest.fn(),
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({ setIconPositions: jest.fn() }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFsActions as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
  useFs: () => mockFs as unknown as ReturnType<typeof FileSystemContext.useFs>,
  useRootFs: () =>
    mockRootFs as unknown as ReturnType<typeof FileSystemContext.useRootFs>,
}));
jest.mock<Partial<typeof UseTitleModule>>(
  "components/system/Window/useTitle",
  () => ({
    __esModule: true,
    default: () => ({
      appendFileToTitle: jest.fn(),
      prependFileToTitle: mockPrependFileToTitle,
    }),
  })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ imgSize, src }: { imgSize?: number; src?: string }) => (
    <img alt="" data-img-size={imgSize} data-src={src} />
  ),
}));

let container: HTMLDivElement;
let root: Root;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const open = async (url: string): Promise<void> => {
  mockUrl = url;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <Properties id={`Properties__${url}`} />
      </ThemeProvider>
    )
  );
  await settle();
};

const row = (heading: string): HTMLTableCellElement | undefined =>
  [...container.querySelectorAll("th")].find((th) => th.textContent === heading)
    ?.nextElementSibling as HTMLTableCellElement | undefined;

const nameField = (): HTMLInputElement => {
  const input = container.querySelector("input[aria-label=Name]");

  if (!(input instanceof HTMLInputElement)) throw new Error("No name");

  return input;
};

describe("the Properties of an Autonomi file", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockFiles.set(
      PHOTO_ANT,
      encodeManifest(singleFileManifest("holiday.jpg", 2048, ADDRESS))
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    mockFiles.clear();
    mockSize.bytes = 100;
    jest.clearAllMocks();
  });

  it("are titled by its name without .ant", async () => {
    await open(PHOTO_ANT);

    expect(mockPrependFileToTitle).toHaveBeenCalledWith(
      "holiday.jpg",
      false,
      true
    );
  });

  it("call it an Autonomi file, with the badge over its file's icon", async () => {
    await open(PHOTO_ANT);

    expect(row("Type of file:")?.textContent).toBe("Autonomi file (.ant)");
    expect(
      [...container.querySelectorAll("tr.header img")].map(
        (image) => (image as HTMLElement).dataset.src
      )
    ).toStrictEqual([PHOTO_ICON, AUTONOMI_BADGE_ICON]);
  });

  it("draw the badge over the 32 px icon, in that icon's own box", async () => {
    await open(PHOTO_ANT);

    const box = container.querySelector("tr.header th > .badged");

    expect(
      [...(box?.querySelectorAll("img") ?? [])].map(({ dataset }) => [
        dataset.src,
        dataset.imgSize,
      ])
    ).toStrictEqual([
      [PHOTO_ICON, "32"],
      [AUTONOMI_BADGE_ICON, "32"],
    ]);
  });

  it("show the address of the file it stands for", async () => {
    await open(PHOTO_ANT);

    expect(row("Address:")?.textContent).toBe(ADDRESS);
    expect(row("Address:")?.className).toBe("address");
  });

  it("show all 64 digits of the address, wrapped, in monospace, to select", async () => {
    await open(PHOTO_ANT);

    const styles = [...document.querySelectorAll("style")]
      .map(({ textContent }) => textContent ?? "")
      .join("");
    const [, addressRule = ""] = /td\.address\{([^}]*)\}/.exec(styles) ?? [];

    expect(row("Address:")?.textContent).toHaveLength(64);
    expect(addressRule).toMatch(/white-space:normal/);
    expect(addressRule).toMatch(/overflow-wrap:anywhere/);
    expect(addressRule).toMatch(/font-family:monospace/);
    expect(addressRule).toMatch(/user-select:text/);
  });

  it("say why it has no one address, for an Autonomi file of several files", async () => {
    mockFiles.set(
      PHOTO_ANT,
      encodeManifest({
        entries: [
          { path: "a", source: { address: ADDRESS, kind: "public" } },
          { path: "b", source: { address: ADDRESS, kind: "public" } },
        ],
      })
    );
    await open(PHOTO_ANT);

    expect(row("Address:")?.textContent).toBe(NOT_ONE_FILE_TEXT);
  });

  it("refuse one over 64 MiB by its size, never reading it", async () => {
    mockSize.bytes = MAX_MANIFEST_BYTES + 1;
    await open(PHOTO_ANT);

    expect(row("Address:")?.textContent).toBe(NOT_VALID_TEXT);
    expect(mockReadFile).not.toHaveBeenCalledWith(PHOTO_ANT);
  });

  it("name it without .ant, and keep the .ant when it is renamed", async () => {
    await open(PHOTO_ANT);

    expect(nameField().value).toBe("holiday.jpg");

    act(() => {
      nameField().value = "beach.png";
    });
    act(() =>
      [...container.querySelectorAll("button")]
        .find((button) => button.textContent === "OK")
        ?.click()
    );
    await settle();

    expect(mockRename).toHaveBeenCalledWith(
      PHOTO_ANT,
      `${DESKTOP_PATH}/beach.png.ant`
    );
  });

  it("leave a file that is not one without an address", async () => {
    await open(`${DESKTOP_PATH}/notes.txt`);

    expect(row("Address:")).toBeUndefined();
    expect(nameField().value).toBe("notes.txt");
  });
});

describe("the Properties of an uploaded file", () => {
  const NOTES = `${DESKTOP_PATH}/notes.txt`;
  const UPLOADED_AT = Date.UTC(2026, 9, 19, 12, 30);
  const recordFiles = new Map<string, string>();

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(async () => {
    setSyncStorage({
      exists: (path) => Promise.resolve(recordFiles.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        Promise.resolve(Buffer.from(recordFiles.get(path) ?? "")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        recordFiles.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    await loadSyncRecords();
    await recordUploaded({
      address: ADDRESS,
      blake3: "12".repeat(32),
      contentType: "text/plain",
      mtimeMs: 0,
      name: "notes.txt",
      path: NOTES,
      size: 100,
      uploadedAt: UPLOADED_AT,
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    resetSyncRecords();
    recordFiles.clear();
    jest.clearAllMocks();
  });

  it("show the address of its last upload, as an Autonomi file's is shown", async () => {
    await open(NOTES);

    expect(row("Address:")?.textContent).toBe(ADDRESS);
    expect(row("Address:")?.className).toBe("address");
    expect(row("Type of file:")?.textContent).toBe("Text Document (.txt)");
  });

  it("show when it was uploaded", async () => {
    await open(NOTES);

    expect(row("Uploaded:")?.textContent).toBe(
      new Date(UPLOADED_AT)
        .toLocaleString(DEFAULT_LOCALE, {
          dateStyle: "long",
          timeStyle: "medium",
        })
        .replace(" at ", ", ")
    );
  });

  it("show neither for a file that was not uploaded", async () => {
    await open(`${DESKTOP_PATH}/other.txt`);

    expect(row("Address:")).toBeUndefined();
    expect(row("Uploaded:")).toBeUndefined();
  });
});
