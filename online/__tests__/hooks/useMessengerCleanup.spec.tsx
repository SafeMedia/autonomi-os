import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as FileSystemContext from "contexts/fileSystem";
import useMessengerCleanup, {
  MESSENGER_CLEANUP_KEY,
} from "hooks/useMessengerCleanup";


const SEEN_EVENTS = "/Users/Public/seenEvents.json";
const PRIVATE_KEY = "nostr_private_key";
const PUBLIC_KEY = "nostr_public_key";
const ROOT_FS = {} as ReturnType<typeof FileSystemContext.useRootFs>;

const mockFiles = new Set<string>();
const mockFsReady = { value: true };
const mockActions = {
  deletePath: jest.fn<Promise<boolean>, [string]>((path) =>
    Promise.resolve(mockFiles.delete(path))
  ),
  exists: jest.fn<Promise<boolean>, [string]>((path) =>
    Promise.resolve(mockFiles.has(path))
  ),
  updateFolder: jest.fn<Promise<void>, [string, string?, string?]>(() =>
    Promise.resolve()
  ),
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockActions as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
  useRootFs: () => (mockFsReady.value ? ROOT_FS : undefined),
}));

const Cleaner = (): React.ReactElement => {
  useMessengerCleanup();

  return <span />;
};

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  });
};

const render = (root: Root): void => {
  act(() => {
    root.render(<Cleaner />);
  });
};

const start = async (): Promise<void> => {
  const root = createRoot(document.createElement("div"));

  render(root);
  await settle();
  act(() => root.unmount());
};

describe("useMessengerCleanup", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    mockFiles.clear();
    mockFsReady.value = true;
  });

  it("deletes the key pair and the seen-messages file, and nothing else", async () => {
    localStorage.setItem(PRIVATE_KEY, "f".repeat(64));
    localStorage.setItem(PUBLIC_KEY, "e".repeat(64));
    localStorage.setItem("autonomi-os-welcome-shown", "true");
    mockFiles.add(SEEN_EVENTS);
    await start();

    expect(
      [PRIVATE_KEY, PUBLIC_KEY].filter(
        (key) => localStorage.getItem(key) !== null
      )
    ).toStrictEqual([]);
    expect(localStorage.getItem("autonomi-os-welcome-shown")).toBe("true");
    expect(mockActions.deletePath.mock.calls).toStrictEqual([[SEEN_EVENTS]]);
    expect(mockActions.updateFolder).toHaveBeenCalledWith(
      "/Users/Public",
      undefined,
      "seenEvents.json"
    );
    expect(localStorage.getItem(MESSENGER_CLEANUP_KEY)).toBe("true");
  });

  it("runs once: a key or file made afterwards stays", async () => {
    await start();
    localStorage.setItem(PRIVATE_KEY, "f".repeat(64));
    mockFiles.add(SEEN_EVENTS);
    await start();

    expect(localStorage.getItem(PRIVATE_KEY)).not.toBeNull();
    expect(mockFiles.has(SEEN_EVENTS)).toBe(true);
    expect(mockActions.deletePath).not.toHaveBeenCalled();
  });

  it("removes the key pair before the file system is ready, and the file once it is", async () => {
    const root = createRoot(document.createElement("div"));

    localStorage.setItem(PRIVATE_KEY, "f".repeat(64));
    mockFiles.add(SEEN_EVENTS);
    mockFsReady.value = false;
    render(root);
    await settle();

    expect(localStorage.getItem(PRIVATE_KEY)).toBeNull();
    expect(mockActions.exists).not.toHaveBeenCalled();

    mockFsReady.value = true;
    render(root);
    await settle();
    act(() => root.unmount());

    expect(mockFiles.has(SEEN_EVENTS)).toBe(false);
    expect(localStorage.getItem(MESSENGER_CLEANUP_KEY)).toBe("true");
  });

  it("tries again on the next start when the file could not be deleted", async () => {
    mockFiles.add(SEEN_EVENTS);
    mockActions.deletePath.mockResolvedValueOnce(false);
    await start();

    expect(localStorage.getItem(MESSENGER_CLEANUP_KEY)).toBeNull();
    expect(mockActions.updateFolder).not.toHaveBeenCalled();

    await start();

    expect(mockFiles.has(SEEN_EVENTS)).toBe(false);
    expect(localStorage.getItem(MESSENGER_CLEANUP_KEY)).toBe("true");
  });
});
