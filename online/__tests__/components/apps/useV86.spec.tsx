import { existsSync } from "fs";
import { join } from "path";
import {
  CompressionStream as NodeCompressionStream,
  DecompressionStream as NodeDecompressionStream,
} from "stream/web";
import { gunzipSync, gzipSync } from "zlib";
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BOOT_FD_CD_HD } from "components/apps/V86/config";
import { isGzipped } from "components/apps/V86/saveState";
import { type V86Config, type V86Starter } from "components/apps/V86/types";
import useV86 from "components/apps/V86/useV86";
import type * as ScreenSizeModule from "components/apps/V86/useV86ScreenSize";
import type * as TitleModule from "components/system/Window/useTitle";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as FileSystemCore from "contexts/fileSystem/core";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import type * as SnapshotsModule from "hooks/useSnapshots";
import { ICON_CACHE, SAVE_PATH } from "utils/constants";
import type * as FunctionsModule from "utils/functions";


const FLOPPY_SIZE = 1440 * 1024;
const LINUX_PATH = "/Users/Public/Documents/Disk images/Linux.bin";
const LINUX_SAVE = join(SAVE_PATH, "Linux.bin.bin.save");
const LINUX_SAVE_ICON = join(ICON_CACHE, `${LINUX_SAVE}.cache`);

type Machine = {
  config: V86Config;
  destroy: jest.Mock;
  keyboard_set_status: jest.Mock;
  listeners: Map<string, () => void>;
  save_state: jest.Mock<Promise<ArrayBuffer>, []>;
};

const mockMachines: Machine[] = [];
const mockFiles = new Map<string, Buffer>();
const mockDeletePath = jest.fn<Promise<boolean>, [string]>();
const mockUpdateFolder = jest.fn<
  Promise<void>,
  [string, string | undefined, string | undefined]
>();
const mockArgument = jest.fn<void, [string, string, string]>();
const mockCreateSnapshot = jest.fn<Promise<string>, [string, Buffer]>();
const mockAppendFileToTitle = jest.fn<void, [string]>();
const mockBufferToUrl = jest.fn<string, [Buffer]>(() => "blob:image");
const mockStarter = jest.fn<V86Starter, [V86Config]>((config) => {
  const machine: Machine = {
    config,
    destroy: jest.fn(),
    keyboard_set_status: jest.fn(),
    listeners: new Map(),
    save_state: jest.fn(() => Promise.resolve(Uint8Array.of(7).buffer)),
  };

  mockMachines.push(machine);

  return {
    add_listener: (event: string, callback: () => void) =>
      machine.listeners.set(event, callback),
    destroy: machine.destroy,
    keyboard_set_status: machine.keyboard_set_status,
    lock_mouse: jest.fn(),
    remove_listener: jest.fn(),
    save_state: machine.save_state,
    v86: { cpu: { devices: { vga: { graphical_mode: false } } } },
  } as unknown as V86Starter;
});

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      deletePath: (path: string) => mockDeletePath(path),
      exists: (path: string) => Promise.resolve(mockFiles.has(path)),
      readFile: (path: string) => {
        const file = mockFiles.get(path);

        return file
          ? Promise.resolve(file)
          : Promise.reject(new Error("ENOENT"));
      },
      updateFolder: (folder: string, newFile?: string, oldFile?: string) =>
        mockUpdateFolder(folder, newFile, oldFile),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof FileSystemCore>>("contexts/fileSystem/core", () => ({
  fs9pV4ToV3: () => ({ fsroot: [], size: 0, version: 3 }),
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  hasProcess: () => true,
  useProcess: () =>
    ({ closing: false, libs: [] }) as unknown as ReturnType<
      typeof ProcessContext.useProcess
    >,
  useProcessesActions: () =>
    ({ argument: mockArgument }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => "V86",
}));
jest.mock<Partial<typeof SnapshotsModule>>("hooks/useSnapshots", () => ({
  useSnapshots: () => ({
    createSnapshot: (name: string, data: Buffer) =>
      mockCreateSnapshot(name, data),
  }),
}));
jest.mock<Partial<typeof ScreenSizeModule>>(
  "components/apps/V86/useV86ScreenSize",
  () => ({
    __esModule: true,
    default: () => ({
      actualSize: jest.fn(),
      sizeWindow: jest.fn(),
      userSized: false,
    }),
  })
);
jest.mock<Partial<typeof TitleModule>>(
  "components/system/Window/useTitle",
  () => ({
    __esModule: true,
    default: () =>
      ({
        appendFileToTitle: (file: string) => mockAppendFileToTitle(file),
      }) as unknown as ReturnType<typeof TitleModule.default>,
  })
);
jest.mock<Partial<typeof FunctionsModule>>("utils/functions", () => ({
  ...jest.requireActual<typeof FunctionsModule>("utils/functions"),
  bufferToUrl: (buffer: Buffer) => mockBufferToUrl(buffer),
  cleanUpBufferUrl: jest.fn(),
  loadFiles: () => Promise.resolve(),
}));

const Host: FC<{ url: string }> = ({ url }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const { askFresh, askingFresh, cancelFresh, showLibrary, startFresh } =
    useV86({
      containerRef,
      id: "V86",
      loading: false,
      setLoading: jest.fn(),
      url,
    });

  return (
    <>
      <button onClick={showLibrary} type="button">
        Library
      </button>
      <button onClick={askFresh} type="button">
        Start fresh
      </button>
      {askingFresh && (
        <div role="alertdialog">
          <button onClick={startFresh} type="button">
            Yes
          </button>
          <button onClick={cancelFresh} type="button">
            Cancel
          </button>
        </div>
      )}
      <div ref={containerRef} />
    </>
  );
};

let host: HTMLDivElement;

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

const startedWith = (): undefined | V86Config =>
  mockStarter.mock.calls.at(-1)?.[0];

const loaded = async (at: number): Promise<void> => {
  act(() => mockMachines[at].listeners.get("emulator-loaded")?.());
  await flush();
};

const press = async (label: string): Promise<void> => {
  const button = [...host.querySelectorAll("button")].find(
    ({ textContent }) => textContent === label
  );

  if (!button) throw new Error(`No ${label} button`);

  act(() => button.click());
  await flush();
};

const pressLibrary = async (): Promise<void> => {
  await press("Library");
  await show("");
};

const asking = (): boolean => host.querySelector("[role=alertdialog]") !== null;

const bootedFrom = (): string | undefined =>
  startedWith()?.initial_state
    ? mockBufferToUrl.mock.calls.at(-1)?.[0].toString()
    : undefined;

describe("what Virtual x86 boots", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    URL.createObjectURL = () => "blob:fs";
    window.V86Starter = mockStarter;
    Object.assign(globalThis, {
      CompressionStream: NodeCompressionStream,
      DecompressionStream: NodeDecompressionStream,
    });
  });

  beforeEach(() => {
    mockFiles.clear();
    mockFiles.set(LINUX_PATH, Buffer.from("kernel"));
    mockFiles.set(
      "/Users/Public/Desktop/FreeDOS.img",
      Buffer.alloc(FLOPPY_SIZE)
    );
    mockDeletePath
      .mockReset()
      .mockImplementation((path) => Promise.resolve(mockFiles.delete(path)));
    mockUpdateFolder.mockReset().mockResolvedValue();
    mockArgument.mockReset();
    mockCreateSnapshot.mockReset().mockResolvedValue("Linux.bin.bin.save");
    mockAppendFileToTitle.mockReset();
    mockBufferToUrl.mockClear();
    mockStarter.mockClear();
    mockMachines.length = 0;
    host = document.createElement("div");
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  afterAll(() => {
    delete (globalThis as { CompressionStream?: unknown }).CompressionStream;
    delete (globalThis as { DecompressionStream?: unknown })
      .DecompressionStream;
  });

  it("asks for the pointer on a click of the machine's screen, as v86 does, and takes the browser's refusal quietly", async () => {
    const refusals: jest.SpyInstance[] = [];
    const request = jest.fn(() => {
      const refused = Promise.reject(new Error("WrongDocumentError"));

      refusals.push(jest.spyOn(refused, "catch"));

      return refused;
    });

    Object.defineProperty(document.body, "requestPointerLock", {
      configurable: true,
      value: request,
    });
    await show(LINUX_PATH);
    await loaded(0);
    act(() => {
      host.lastElementChild?.dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
    });
    await flush();
    delete (document.body as { requestPointerLock?: unknown })
      .requestPointerLock;

    expect(request).toHaveBeenCalledTimes(1);
    expect(refusals[0]).toHaveBeenCalledTimes(1);
  });

  it("boots nothing when it is opened with no disk image: its library shows", async () => {
    await show("");

    expect(mockArgument).not.toHaveBeenCalled();
    expect(mockStarter).not.toHaveBeenCalled();
  });

  it("boots the Linux the library downloaded as the window's file, as its tile and the Terminal's linux command open it", async () => {
    await show(LINUX_PATH);

    expect(startedWith()?.bzimage).toStrictEqual({
      async: false,
      size: "kernel".length,
      url: "blob:image",
      use_parts: false,
    });
    expect(startedWith()?.initial_state).toBeUndefined();
  });

  it("has no Linux image of the OS to boot: the OS ships none, the library downloads it from Autonomi", () => {
    expect(existsSync(join(process.cwd(), "public/System/linux.bin"))).toBe(
      false
    );
  });

  it("boots the disk image it is opened with, and no other", async () => {
    await show("/Users/Public/Desktop/FreeDOS.img");

    expect(mockArgument).not.toHaveBeenCalled();
    expect(startedWith()?.fda?.size).toBe(FLOPPY_SIZE);
    expect(startedWith()?.boot_order).toBe(BOOT_FD_CD_HD);
  });

  it("boots once, however often the window draws while the machine loads", async () => {
    await show(LINUX_PATH);
    await show(LINUX_PATH);
    await loaded(0);
    await show(LINUX_PATH);

    expect(mockStarter).toHaveBeenCalledTimes(1);
    expect(mockAppendFileToTitle).toHaveBeenLastCalledWith("Linux.bin");
  });

  it("leaves a machine for the library: its keyboard taken away, the window's file emptied at once, its state saved by its image's name, gzip-compressed, then stopped", async () => {
    await show(LINUX_PATH);
    await loaded(0);
    await pressLibrary();

    const [machine] = mockMachines;
    const [name, saved] = mockCreateSnapshot.mock.calls[0];

    expect(machine.keyboard_set_status).toHaveBeenLastCalledWith(false);
    expect(mockArgument).toHaveBeenCalledWith("V86", "url", "");
    expect(mockAppendFileToTitle).toHaveBeenLastCalledWith("");
    expect([
      mockCreateSnapshot.mock.calls.length,
      name,
      isGzipped(saved),
      [...gunzipSync(saved)],
    ]).toStrictEqual([1, "Linux.bin.bin.save", true, [7]]);
    expect(machine.destroy).toHaveBeenCalledTimes(1);
  });

  it("boots the image again, chosen again, from the state it was left in: once that state is saved", async () => {
    const save = Promise.withResolvers<string>();

    mockCreateSnapshot.mockReturnValue(save.promise);
    await show(LINUX_PATH);
    await loaded(0);
    await pressLibrary();
    await show(LINUX_PATH);

    expect(mockStarter).toHaveBeenCalledTimes(1);

    mockFiles.set(LINUX_SAVE, gzipSync(Buffer.from("state")));
    await act(() => {
      save.resolve("Linux.bin.bin.save");

      return save.promise;
    });
    await flush();

    expect(mockStarter).toHaveBeenCalledTimes(2);
    expect(startedWith()?.initial_state).toStrictEqual({ url: "blob:image" });
    expect(bootedFrom()).toBe("state");
  });

  it("boots from a save made before saves were compressed as it is", async () => {
    mockFiles.set(LINUX_SAVE, Buffer.from("state"));
    await show(LINUX_PATH);

    expect(bootedFrom()).toBe("state");
  });

  it("boots from scratch when its save cannot be read", async () => {
    mockFiles.set(LINUX_SAVE, Buffer.from([0x1f, 0x8b, 1, 2, 3]));
    await show(LINUX_PATH);

    expect(mockStarter).toHaveBeenCalledTimes(1);
    expect(startedWith()?.initial_state).toBeUndefined();
  });

  it("stops a machine left while it booted once it has loaded, never shown nor saved", async () => {
    await show(LINUX_PATH);
    await pressLibrary();
    await loaded(0);

    expect(mockMachines[0].destroy).toHaveBeenCalledTimes(1);
    expect(mockCreateSnapshot).not.toHaveBeenCalled();
    expect(mockAppendFileToTitle).not.toHaveBeenCalledWith("Linux.bin");
  });

  it("shows only the machine chosen again after one left while it booted", async () => {
    await show(LINUX_PATH);
    await pressLibrary();
    await show(LINUX_PATH);
    await loaded(0);
    await loaded(1);

    expect(mockStarter).toHaveBeenCalledTimes(2);
    expect(mockMachines[0].destroy).toHaveBeenCalledTimes(1);
    expect(mockMachines[1].destroy).not.toHaveBeenCalled();
    expect(mockAppendFileToTitle).toHaveBeenLastCalledWith("Linux.bin");
  });

  it("asks before it starts fresh, the machine's keyboard taken away meanwhile; canceled, the machine goes on with its keyboard", async () => {
    mockFiles.set(LINUX_SAVE, gzipSync(Buffer.from("state")));
    await show(LINUX_PATH);
    await loaded(0);

    const [machine] = mockMachines;

    expect(machine.keyboard_set_status).toHaveBeenLastCalledWith(true);

    await press("Start fresh");

    expect([asking(), machine.keyboard_set_status.mock.lastCall]).toStrictEqual(
      [true, [false]]
    );

    await press("Cancel");

    expect([asking(), machine.keyboard_set_status.mock.lastCall]).toStrictEqual(
      [false, [true]]
    );
    expect(machine.destroy).not.toHaveBeenCalled();
    expect([
      mockDeletePath.mock.calls.length,
      mockStarter.mock.calls.length,
    ]).toStrictEqual([0, 1]);
  });

  it("starts fresh: the machine stopped, its state unsaved, its save and the save's picture discarded, the Snapshots folder told, and the image booted from scratch", async () => {
    mockFiles.set(LINUX_SAVE, gzipSync(Buffer.from("state")));
    mockFiles.set(LINUX_SAVE_ICON, Buffer.from("png"));
    await show(LINUX_PATH);
    await loaded(0);

    expect(bootedFrom()).toBe("state");

    await press("Start fresh");
    await press("Yes");

    const [machine] = mockMachines;

    expect([
      asking(),
      machine.destroy.mock.calls.length,
      machine.save_state.mock.calls.length,
      mockCreateSnapshot.mock.calls.length,
    ]).toStrictEqual([false, 1, 0, 0]);
    expect([
      mockDeletePath.mock.calls,
      mockUpdateFolder.mock.calls,
    ]).toStrictEqual([
      [[LINUX_SAVE], [LINUX_SAVE_ICON]],
      [[SAVE_PATH, undefined, "Linux.bin.bin.save"]],
    ]);
    expect([
      mockStarter.mock.calls.length,
      startedWith()?.initial_state,
    ]).toStrictEqual([2, undefined]);

    await loaded(1);

    expect([
      mockMachines[1].destroy.mock.calls.length,
      mockAppendFileToTitle.mock.lastCall,
    ]).toStrictEqual([0, ["Linux.bin"]]);
  });

  it("starts fresh while the machine still boots: the one booting is stopped once it has loaded, never shown", async () => {
    await show(LINUX_PATH);
    await press("Start fresh");
    await press("Yes");
    await loaded(0);
    await loaded(1);

    expect(mockStarter).toHaveBeenCalledTimes(2);
    expect(mockMachines[0].destroy).toHaveBeenCalledTimes(1);
    expect(mockMachines[1].destroy).not.toHaveBeenCalled();
    expect(mockAppendFileToTitle).toHaveBeenLastCalledWith("Linux.bin");
  });
});
