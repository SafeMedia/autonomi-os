import { act } from "react";
import { createRoot } from "react-dom/client";
import type * as ShortcutsModule from "components/apps/AppStore/useShortcuts";
import { type ShortcutRequest } from "components/apps/AppStore/useShortcuts";
import type * as FileSystemContext from "contexts/fileSystem";
import useRestoredShortcuts, {
  RESTORED_SHORTCUTS_KEY,
} from "hooks/useRestoredShortcuts";
import type * as PackStore from "utils/apps/packStore";
import { markAppsRegistered } from "utils/apps/registryState";
import { EXECUTABLE_ICON } from "utils/constants";


const mockWriteShortcut = jest.fn<
  Promise<string | undefined>,
  [ShortcutRequest]
>(() => Promise.resolve("/Users/Public/Start Menu/Games/Pinball.url"));
const mockListInstalledApps = jest.fn<Promise<unknown[]>, []>();
const mockDeletion = { log: "" };

jest.mock<Partial<typeof ShortcutsModule>>(
  "components/apps/AppStore/useShortcuts",
  () => ({
    __esModule: true,
    default: () => ({
      moveShortcut: () => Promise.resolve(undefined),
      removeShortcuts: () => Promise.resolve(),
      writeShortcut: mockWriteShortcut,
    }),
  })
);
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFs: () => ({}) as ReturnType<typeof FileSystemContext.useFs>,
  useRootFs: () =>
    ({
      _getFs: () => ({
        fs: { unwrap: () => ({ getDeletionLog: () => mockDeletion.log }) },
      }),
    }) as unknown as ReturnType<typeof FileSystemContext.useRootFs>,
}));
jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  listInstalledApps: () =>
    mockListInstalledApps() as ReturnType<typeof PackStore.listInstalledApps>,
}));

const Restorer = (): React.ReactElement => {
  useRestoredShortcuts();

  return <span />;
};

const start = async (): Promise<void> => {
  const root = createRoot(document.createElement("div"));

  act(() => {
    root.render(<Restorer />);
  });
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
  act(() => root.unmount());
};

describe("useRestoredShortcuts", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    markAppsRegistered();
  });

  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    mockDeletion.log = "";
  });

  it("writes the Games entry of an installed Pinball or Quake III once, and none for other apps", async () => {
    mockListInstalledApps.mockResolvedValue([
      {
        identity: "pinball",
        manifest: { name: "Pinball", publisher: "Autonomi OS" },
      },
      { identity: "vim", manifest: { name: "Vim", publisher: "Tests" } },
    ]);
    await start();
    await start();

    expect(mockWriteShortcut.mock.calls).toStrictEqual([
      [
        {
          folder: "Games",
          icon: EXECUTABLE_ICON,
          id: "pinball",
          name: "Pinball",
          pid: "app-pinball",
          publisher: "Autonomi OS",
        },
      ],
    ]);
    expect(localStorage.getItem(RESTORED_SHORTCUTS_KEY)).toBe("true");
  });

  it("leaves an entry the user had deleted deleted, and all of them when Games was deleted", async () => {
    const installed = [
      { identity: "pinball", manifest: { name: "Pinball", publisher: "P" } },
      {
        identity: "quake3",
        manifest: { name: "Quake III Arena", publisher: "Q" },
      },
    ];

    mockListInstalledApps.mockResolvedValue(installed);
    mockDeletion.log = "d/Users/Public/Start Menu/Games/Pinball.url\n";
    await start();

    expect(mockWriteShortcut.mock.calls.map(([{ id }]) => id)).toStrictEqual([
      "quake3",
    ]);

    localStorage.clear();
    mockWriteShortcut.mockClear();
    mockDeletion.log = "d/Users/Public/Start Menu/Games\n";
    await start();

    expect(mockWriteShortcut).not.toHaveBeenCalled();
  });

  it("tries again on the next start when the installed apps cannot be read", async () => {
    mockListInstalledApps.mockRejectedValueOnce(new Error("no database"));
    await start();

    expect(mockWriteShortcut).not.toHaveBeenCalled();
    expect(localStorage.getItem(RESTORED_SHORTCUTS_KEY)).toBeNull();
  });
});
