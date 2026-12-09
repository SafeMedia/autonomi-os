import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import Photos, {
  ADDRESS_LABEL,
  NOT_ADDRESS_TEXT,
  NOT_IMAGE_TEXT,
} from "components/apps/Photos";
import type * as UsePanZoomModule from "components/apps/Photos/usePanZoom";
import type * as UseFileDropModule from "components/system/Files/FileManager/useFileDrop";
import type * as UseTitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as ViewportContext from "contexts/viewport";
import defaultTheme from "styles/defaultTheme";
import type * as AutonomiSource from "utils/apps/autonomiSource";


const ADDRESS = "a".repeat(64);
const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44,
  0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0,
]);

const PHOTO = "/Users/Public/Pictures/photo.png";

const mockDownload = jest.fn<Promise<Uint8Array>, [string]>();
const mockTitle = jest.fn();
const mockZoomIn = jest.fn();
let mockWindow: HTMLDivElement;
let mockUrl: string;

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    ({ componentWindow: mockWindow, url: mockUrl }) as unknown as ReturnType<
      typeof ProcessContext.useProcess
    >,
  useProcessesActions: () =>
    ({ url: jest.fn() }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      readFile: () => Promise.resolve(Buffer.from("file")),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof ViewportContext>>("contexts/viewport", () => ({
  useViewport: () =>
    ({ toggleFullscreen: jest.fn() }) as unknown as ReturnType<
      typeof ViewportContext.useViewport
    >,
}));
jest.mock<Partial<typeof UseTitleModule>>(
  "components/system/Window/useTitle",
  () => ({
    __esModule: true,
    default: () => ({
      appendFileToTitle: jest.fn(),
      prependFileToTitle: mockTitle,
    }),
  })
);
jest.mock<Partial<typeof UseFileDropModule>>(
  "components/system/Files/FileManager/useFileDrop",
  () => ({
    __esModule: true,
    default: () =>
      ({}) as unknown as ReturnType<typeof UseFileDropModule.default>,
  })
);
jest.mock<Partial<typeof UsePanZoomModule>>(
  "components/apps/Photos/usePanZoom",
  () => ({
    __esModule: true,
    default: () => ({ reset: jest.fn(), scale: 1, zoomIn: mockZoomIn }),
    panZoomConfig: jest.requireActual<typeof UsePanZoomModule>(
      "components/apps/Photos/usePanZoom"
    ).panZoomConfig,
  })
);
jest.mock<Partial<typeof AutonomiSource>>("utils/apps/autonomiSource", () => ({
  ...jest.requireActual<typeof AutonomiSource>("utils/apps/autonomiSource"),
  downloadFromAutonomi: (file: AutonomiSource.AutonomiFileRef) => {
    if (typeof file !== "string") throw new TypeError("Not an address");

    return mockDownload(file);
  },
}));

let container: HTMLDivElement;
let root: Root;

const flush = async (): Promise<void> => {
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 20);
      })
  );
};

const view = async (text: string): Promise<void> => {
  const field = container.querySelector(
    `[aria-label='${ADDRESS_LABEL}']`
  ) as HTMLInputElement;

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() =>
    (container.querySelector("form.address") as HTMLFormElement).dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true })
    )
  );
  await flush();
};

const shownSrc = (): null | string | undefined =>
  container.querySelector("img")?.getAttribute("src");

const status = (): string =>
  container.querySelector(".remote-status")?.textContent ?? "";

describe("the Photo Viewer's Autonomi address", () => {
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    let made = 0;

    mockUrl = "";
    mockWindow = document.createElement("div");

    URL.createObjectURL ??= (): string => "";
    URL.revokeObjectURL ??= (): void => undefined;
    jest.spyOn(URL, "createObjectURL").mockImplementation(() => {
      made += 1;

      return made === 1 ? "blob:image" : `blob:image${made}`;
    });
    jest.spyOn(URL, "revokeObjectURL");
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <Photos id="Photos" />
        </ThemeProvider>
      )
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.clearAllMocks();
  });

  it("downloads the image at an address, in either form, and shows it, named by its address", async () => {
    mockDownload.mockResolvedValue(PNG);
    await view(`autonomi://${ADDRESS}`);

    expect(mockDownload).toHaveBeenCalledWith(ADDRESS);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "blob:image"
    );
    expect(mockTitle).toHaveBeenCalledWith(expect.stringContaining("aaaa"));
    expect(status()).toBe("");
  });

  it("refuses text that is no address, and a file that is no image, saying so", async () => {
    await view("not an address");

    expect(status()).toBe(NOT_ADDRESS_TEXT);
    expect(mockDownload).not.toHaveBeenCalled();

    mockDownload.mockResolvedValue(Uint8Array.from(Buffer.from("plain text")));
    await view(ADDRESS);

    expect(status()).toBe(NOT_IMAGE_TEXT);
    expect(container.querySelector("img")?.getAttribute("src")).toBeNull();
  });

  it("shows the image over the file open, and the file again once another is opened", async () => {
    act(() => root.unmount());
    mockUrl = PHOTO;
    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <Photos id="Photos" />
        </ThemeProvider>
      )
    );
    await flush();

    expect(shownSrc()).toBe("blob:image");

    mockDownload.mockResolvedValue(PNG);
    await view(ADDRESS);

    expect(shownSrc()).toBe("blob:image2");
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
  });

  it("lets go of each image's object URL once it is replaced, and of the last as the window closes", async () => {
    mockDownload.mockResolvedValue(PNG);
    await view(ADDRESS);
    await view("b".repeat(64));

    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:image");
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith("blob:image2");

    act(() => root.unmount());

    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:image2");

    root = createRoot(container);
  });

  it("zooms with the keys on an image from Autonomi, with no file open", async () => {
    mockDownload.mockResolvedValue(PNG);
    await view(ADDRESS);
    act(() => {
      mockWindow.dispatchEvent(new KeyboardEvent("keydown", { key: "+" }));
    });

    expect(mockZoomIn).toHaveBeenCalledTimes(1);
  });
});
