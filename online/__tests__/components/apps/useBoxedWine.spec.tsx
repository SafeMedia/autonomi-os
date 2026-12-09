import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as ConfigModule from "components/apps/BoxedWine/config";
import useBoxedWine, {
  programParams,
} from "components/apps/BoxedWine/useBoxedWine";
import type * as EmscriptenMountModule from "components/system/Files/FileManager/useEmscriptenMount";
import type * as TitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as FunctionsModule from "utils/functions";
import type * as LoadersModule from "utils/loaders";


const WINE_LOADER = "/root/base/bin/wine";

const mockArgument = jest.fn();
const mockLoadFiles = jest.fn(() => Promise.resolve());
const mockReads = new Map<string, PromiseWithResolvers<Buffer>>();

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      readFile: (path: string) => {
        const read = Promise.withResolvers<Buffer>();

        mockReads.set(path, read);

        return read.promise;
      },
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    ({ libs: [] }) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({ argument: mockArgument }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof ConfigModule>>(
  "components/apps/BoxedWine/config",
  () => ({ getConfig: () => "" })
);
jest.mock<Partial<typeof LoadersModule>>("utils/loaders", () => ({
  loadZipFunctions: () =>
    Promise.resolve({
      unzip: () => Promise.resolve({}),
      zipAsync: () => Promise.resolve(new Uint8Array()),
    } as unknown as Awaited<ReturnType<typeof LoadersModule.loadZipFunctions>>),
}));
jest.mock<Partial<typeof EmscriptenMountModule>>(
  "components/system/Files/FileManager/useEmscriptenMount",
  () => ({ __esModule: true, default: () => jest.fn() })
);
jest.mock<Partial<typeof TitleModule>>(
  "components/system/Window/useTitle",
  () => ({
    __esModule: true,
    default: () =>
      ({ appendFileToTitle: jest.fn() }) as unknown as ReturnType<
        typeof TitleModule.default
      >,
  })
);
jest.mock<Partial<typeof FunctionsModule>>("utils/functions", () => ({
  ...jest.requireActual<typeof FunctionsModule>("utils/functions"),
  loadFiles: () => mockLoadFiles(),
}));

const Host: FC<{ url: string }> = ({ url }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useBoxedWine({
    containerRef,
    id: "BoxedWine",
    loading: false,
    setLoading: jest.fn(),
    url,
  });

  return <div ref={containerRef} />;
};

let root: Root;

const flush = async (): Promise<void> => {
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 10);
      })
  );
};

const show = async (url: string): Promise<void> => {
  act(() => root.render(<Host url={url} />));
  await flush();
};

const read = async (path: string): Promise<void> => {
  mockReads.get(path)?.resolve(Buffer.from("MZ"));
  await flush();
};

describe("where BoxedWine starts a program", () => {
  it("starts a program in a folder of its zip in that folder", () => {
    expect(programParams("tuxpaint/tuxpaint.exe")).toStrictEqual({
      p: "tuxpaint.exe",
      work: "d:/tuxpaint",
    });
    expect(
      programParams("AbiWord-2.4.6/AbiWord/bin/AbiWord.exe")
    ).toStrictEqual({ p: "AbiWord.exe", work: "d:/AbiWord-2.4.6/AbiWord/bin" });
  });

  it("starts one at the zip's root there", () => {
    expect(programParams("notepad++.exe")).toStrictEqual({
      p: "notepad++.exe",
    });
  });

  it("keeps the root for a path the shell would cut at an & or an =", () => {
    expect(programParams("Tom & Jerry/game.exe")).toStrictEqual({
      p: "Tom & Jerry/game.exe",
    });
  });
});

describe("a BoxedWine program, left for the library as it loads", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockReads.clear();
    mockArgument.mockClear();
    mockLoadFiles.mockClear();
    window.FS = { close: jest.fn() };
    window.BoxedWineShell = (onLoad) => onLoad();
    root = createRoot(document.createElement("div"));
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it("never boots once Library is pressed", async () => {
    await show("/Programs/Old.exe");
    await show("");
    await read("/Programs/Old.exe");

    expect(mockLoadFiles).not.toHaveBeenCalled();
  });

  it("doesn't send the window back from the program opened after it", async () => {
    await show("/Programs/Old.exe");
    await read("/Programs/Old.exe");

    const { close } = window.FS as { close: (stream: object) => void };

    await show("");
    await show("/Programs/New.exe");
    act(() => close({ path: WINE_LOADER }));

    expect(mockLoadFiles).toHaveBeenCalledTimes(1);
    expect(mockArgument).not.toHaveBeenCalled();
  });
});
