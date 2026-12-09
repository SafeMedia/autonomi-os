import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import useEmulator from "components/apps/Emulator/useEmulator";
import type * as EmscriptenMountModule from "components/system/Files/FileManager/useEmscriptenMount";
import type * as TitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as IsolatedModule from "hooks/useIsolatedContentWindow";
import type * as SnapshotsModule from "hooks/useSnapshots";
import type * as FunctionsModule from "utils/functions";


const mockCreateSnapshot = jest.fn<Promise<string>, [string, Buffer, Buffer]>();
const mockMakeFrame = jest.fn<Window & typeof globalThis, []>(() => {
  const iframe = document.createElement("iframe");

  document.body.append(iframe);

  return iframe.contentWindow as Window & typeof globalThis;
});

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      exists: () => Promise.resolve(false),
      readFile: () => Promise.resolve(Buffer.from("rom")),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcess: () =>
    ({ closing: false, libs: [] }) as unknown as ReturnType<
      typeof ProcessContext.useProcess
    >,
  useProcessesActions: () =>
    ({ linkElement: jest.fn() }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof SnapshotsModule>>("hooks/useSnapshots", () => ({
  useSnapshots: () => ({
    createSnapshot: (name: string, data: Buffer, icon?: unknown) =>
      mockCreateSnapshot(name, data, icon as Buffer),
  }),
}));
jest.mock<Partial<typeof IsolatedModule>>(
  "hooks/useIsolatedContentWindow",
  () => ({ __esModule: true, default: () => () => mockMakeFrame() })
);
jest.mock<Partial<typeof EmscriptenMountModule>>(
  "components/system/Files/FileManager/useEmscriptenMount",
  () => ({ __esModule: true, default: () => jest.fn() })
);
jest.mock<Partial<typeof TitleModule>>(
  "components/system/Window/useTitle",
  () => ({
    __esModule: true,
    default: () =>
      ({ prependFileToTitle: jest.fn() }) as unknown as ReturnType<
        typeof TitleModule.default
      >,
  })
);
jest.mock<Partial<typeof FunctionsModule>>("utils/functions", () => ({
  ...jest.requireActual<typeof FunctionsModule>("utils/functions"),
  bufferToUrl: () => "blob:rom",
  loadFiles: () => Promise.resolve(),
}));

const Host: FC<{ url: string }> = ({ url }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEmulator({
    containerRef,
    id: "Emulator",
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

const frameAt = (index: number): Window =>
  mockMakeFrame.mock.results.at(index)?.value as Window;

const startGame = (): HTMLButtonElement => {
  const frame = frameAt(-1);
  const saveState = document.createElement("button");

  saveState.addEventListener("click", () =>
    frame.EJS_onSaveState?.({
      screenshot: new Uint8Array([1]),
      state: new Uint8Array([2]),
    })
  );
  frame.EJS_onGameStart?.({
    detail: {
      emulator: {
        elements: { buttons: { saveState }, container: frame.document.body },
      },
    },
  } as Parameters<NonNullable<Window["EJS_onGameStart"]>>[0]);

  return saveState;
};

describe("the emulator's game, left for the library", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockCreateSnapshot.mockReset();
    mockMakeFrame.mockClear();
    root = createRoot(document.createElement("div"));
  });

  afterEach(() => {
    act(() => root.unmount());
    document.body.replaceChildren();
  });

  it("is saved, then stopped with its frame's globals left as they are, and its frame taken away", async () => {
    mockCreateSnapshot.mockResolvedValue("Pong.nes.sav");
    await show("/Games/Pong.nes");

    const frame = frameAt(0);
    const resets: unknown[] = [];

    frame.EJS_RESET_VARS = ["document"] as unknown as boolean;
    frame.EJS_terminate = () => {
      resets.push(frame.EJS_RESET_VARS);
    };
    act(() => {
      startGame();
    });
    await flush();
    await show("");

    expect(mockCreateSnapshot).toHaveBeenCalledWith(
      "Pong.nes.sav",
      Buffer.from([2]),
      Buffer.from([1])
    );
    expect(mockMakeFrame).toHaveBeenCalledTimes(1);
    expect([resets, document.querySelectorAll("iframe").length]).toStrictEqual([
      [false, false],
      0,
    ]);
  });

  it("is saved before the next game is made", async () => {
    const save = Promise.withResolvers<string>();

    mockCreateSnapshot.mockReturnValue(save.promise);
    await show("/Games/Pong.nes");
    act(() => {
      startGame();
    });
    await flush();
    await show("");
    await show("/Games/Pong.nes");

    expect(mockMakeFrame).toHaveBeenCalledTimes(1);

    await act(() => {
      save.resolve("Pong.nes.sav");

      return save.promise;
    });
    await flush();

    expect(mockMakeFrame).toHaveBeenCalledTimes(2);
    expect(frameAt(1).document.querySelector("#emulator")).not.toBeNull();
  });
});
