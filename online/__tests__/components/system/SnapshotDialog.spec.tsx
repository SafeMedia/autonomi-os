import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as OpenRestoreModule from "components/apps/RestoreFiles/useOpenRestoreFiles";
import { getNotices } from "components/system/Notices/functions";
import {
  ADD_LABEL,
  BACK_LABEL,
  CHOOSE_TEXT,
  DELETE_LABEL,
  DOWNLOAD_LABEL,
  NOT_CLEARED_NOTICE_ID,
  notClearedText,
  REPLACE_LABEL,
  SnapshotDialog,
} from "components/system/SnapshotDialog";
import {
  closeSnapshotDialog,
  openSnapshotDialog,
} from "components/system/SnapshotDialog/snapshotDialogStore";
import type * as WelcomeStoreModule from "components/system/WelcomeDialog/welcomeStore";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as CurrentUserModule from "hooks/useCurrentUser";
import type * as ClearModule from "utils/apps/clearForSnapshot";
import type * as PublicSnapshotModule from "utils/apps/publicSnapshot";
import {
  resetRestore,
  restoreSnapshot,
  showRestoreList,
} from "utils/apps/restoreList";
import type * as RestoreListModule from "utils/apps/restoreList";


const WALLET = "0xabc";
const ADDRESS = "a".repeat(64);
const LIST = { listAddress: ADDRESS, records: [], savedAt: 0, wallet: WALLET };
const PUBLIC_LIST = {
  listAddress: "b".repeat(64),
  records: [{ path: "/Users/Public/Documents/c.txt" }],
  savedAt: 0,
  wallet: "0xdef",
} as unknown as RestoreListModule.RestoreList;
const EMPTY_PLAN = { files: [], localOnly: [], truncated: false };
const USED_PLAN = {
  files: ["/Users/Public/Documents/a.txt", "/Users/Public/Pictures/b.png"],
  localOnly: ["/Users/Public/Documents/a.txt"],
  truncated: false,
};

const mockOpenRestore = jest.fn();
const mockFind = jest.fn<Promise<RestoreListModule.RestoreFindEnd>, []>();
const mockOpenPrivate = jest.fn<
  Promise<RestoreListModule.RestoreFindEnd>,
  [string, Uint8Array, ((text: string) => void)?]
>();
const mockLoad = jest.fn<
  Promise<PublicSnapshotModule.SnapshotLoadEnd>,
  [string]
>();
const mockPlan = jest.fn<Promise<ClearModule.ClearPlan>, []>();
const mockClear = jest.fn<
  Promise<{ deleted: number; failed: number }>,
  [unknown, ClearModule.ClearPlan]
>(() => Promise.resolve({ deleted: 2, failed: 0 }));

jest.mock<Partial<typeof OpenRestoreModule>>(
  "components/apps/RestoreFiles/useOpenRestoreFiles",
  () => ({ __esModule: true, default: () => mockOpenRestore })
);
const mockShowWelcome = jest.fn<void, []>();

jest.mock<Partial<typeof WelcomeStoreModule>>(
  "components/system/WelcomeDialog/welcomeStore",
  () => ({ showWelcomeNow: () => mockShowWelcome() })
);
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({}) as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
  useRootFs: jest.fn(),
}));
jest.mock<Partial<typeof CurrentUserModule>>("hooks/useCurrentUser", () => ({
  useCurrentUser: () => WALLET,
}));
jest.mock<Partial<typeof RestoreListModule>>("utils/apps/restoreList", () => ({
  ...jest.requireActual<typeof RestoreListModule>("utils/apps/restoreList"),
  findBackedUpList: () => mockFind(),
  openPrivateSnapshot: (address, bytes, onStatus) =>
    mockOpenPrivate(address, bytes, onStatus),
}));
jest.mock<Partial<typeof ClearModule>>("utils/apps/clearForSnapshot", () => ({
  clearFiles: (fs, plan) => mockClear(fs, plan as ClearModule.ClearPlan),
  planClear: () => mockPlan(),
}));
jest.mock<Partial<typeof PublicSnapshotModule>>(
  "utils/apps/publicSnapshot",
  () => ({
    ...jest.requireActual<typeof PublicSnapshotModule>(
      "utils/apps/publicSnapshot"
    ),
    loadPublicSnapshot: (text: string) => mockLoad(text),
  })
);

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

const buttons = (): HTMLButtonElement[] => [
  ...document.body.querySelectorAll("button"),
];

const press = async (label: string): Promise<void> => {
  const button = buttons().find(({ textContent }) => textContent === label);

  if (!button) throw new Error(`No ${label} button`);
  act(() => button.click());
  await flush();
};

const open = async (from?: "welcome"): Promise<void> => {
  act(() => root.render(<SnapshotDialog />));
  act(() => openSnapshotDialog({ from }));
  await flush();
};

const holdLook = (): (() => Promise<void>) => {
  let end: ((value: RestoreListModule.RestoreFindEnd) => void) | undefined;

  mockFind.mockReturnValue(
    new Promise((resolve) => {
      end = resolve;
    })
  );

  return async () => {
    showRestoreList(LIST);
    end?.({ list: LIST, status: "found" });
    await flush();
  };
};

const loadAddress = async (): Promise<void> => {
  const field = document.body.querySelector(
    "[aria-label='OS snapshot address']"
  ) as HTMLInputElement;

  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(field, ADDRESS);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await press("Load");
};

describe("the OS snapshot dialog", () => {
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    mockFind.mockResolvedValue({ list: LIST, status: "found" });
    mockLoad.mockResolvedValue({
      list: LIST,
      status: "loaded",
      text: "Loaded.",
    });
  });

  afterEach(() => {
    act(() => closeSnapshotDialog());
    act(() => root.unmount());
    container.remove();
    resetRestore();
    jest.clearAllMocks();
  });

  it("looks for the wallet's snapshot at once and, found, restores it among the files there with Add to this OS", async () => {
    await open();

    expect(mockFind).toHaveBeenCalledTimes(1);

    await press(DOWNLOAD_LABEL);
    await press(ADD_LABEL);

    expect(mockOpenRestore).toHaveBeenCalledTimes(1);
    expect(mockPlan).not.toHaveBeenCalled();
    expect(mockClear).not.toHaveBeenCalled();
  });

  it("says how many files and apps the snapshot lists, and that Restore files offers its apps again", async () => {
    mockFind.mockResolvedValue({
      list: {
        ...LIST,
        apps: [{ id: "example.hello" }],
      } as unknown as RestoreListModule.RestoreList,
      status: "found",
    });
    await open();
    await press(DOWNLOAD_LABEL);

    expect(document.body.textContent).toContain(CHOOSE_TEXT(0, 1));
    expect(CHOOSE_TEXT(0, 1)).toBe(
      "The snapshot lists 0 files and 1 app. Replace this OS clears your files first, so the OS holds the snapshot alone; Add to this OS restores it among the files you have. Either way, Restore files then offers its app to install again, with its settings."
    );
    expect(CHOOSE_TEXT(2)).toBe(
      "The snapshot lists 2 files. Replace this OS clears your files first, so the OS holds the snapshot alone; Add to this OS restores it among the files you have."
    );
  });

  it("loads another snapshot by address, and replaces an OS with nothing of the user's without a question", async () => {
    mockFind.mockResolvedValue({ status: "none", text: "No list." });
    mockPlan.mockResolvedValue(EMPTY_PLAN);
    await open();
    await loadAddress();
    await press(REPLACE_LABEL);

    expect(mockLoad).toHaveBeenCalledWith(ADDRESS);
    expect(mockClear).not.toHaveBeenCalled();
    expect(mockOpenRestore).toHaveBeenCalledTimes(1);
  });

  it("opens a private snapshot loaded by address with the wallet, and restores it", async () => {
    const sealed = Uint8Array.from([1, 2, 3]);

    mockFind.mockResolvedValue({ status: "none", text: "No list." });
    mockLoad.mockResolvedValue({
      address: ADDRESS,
      bytes: sealed,
      status: "private",
      text: "Private.",
    });
    mockOpenPrivate.mockResolvedValue({ list: LIST, status: "found" });
    await open();
    await loadAddress();
    await press(ADD_LABEL);

    expect(mockOpenPrivate).toHaveBeenCalledWith(
      ADDRESS,
      sealed,
      expect.any(Function)
    );
    expect(mockOpenRestore).toHaveBeenCalledTimes(1);
  });

  it("says why a private snapshot loaded by address was not opened", async () => {
    mockFind.mockResolvedValue({ status: "none", text: "No list." });
    mockLoad.mockResolvedValue({
      address: ADDRESS,
      bytes: Uint8Array.from([1]),
      status: "private",
      text: "Private.",
    });
    mockOpenPrivate.mockImplementation((_address, _bytes, onStatus) => {
      onStatus?.("Saved with another wallet.");

      return Promise.resolve({
        status: "failed",
        text: "Saved with another wallet.",
      });
    });
    await open();
    await loadAddress();

    expect(document.body.textContent).toContain("Saved with another wallet.");
    expect(buttons().map(({ textContent }) => textContent)).not.toContain(
      ADD_LABEL
    );
    expect(mockOpenRestore).not.toHaveBeenCalled();
  });

  it("says how many of the user's files are only in this browser before replacing, and deletes them only on Delete and replace", async () => {
    mockPlan.mockResolvedValue(USED_PLAN);
    await open();
    await press(DOWNLOAD_LABEL);
    await press(REPLACE_LABEL);

    expect(document.body.textContent).toContain(
      "Replacing deletes 2 of your files from this OS. 1 of them is only in this browser"
    );
    expect(mockClear).not.toHaveBeenCalled();

    await press(DELETE_LABEL);

    expect(mockClear.mock.calls[0][1]).toBe(USED_PLAN);
    expect(mockOpenRestore).toHaveBeenCalledTimes(1);
  });

  it("deletes nothing when the user goes back from the question", async () => {
    mockPlan.mockResolvedValue(USED_PLAN);
    await open();
    await press(DOWNLOAD_LABEL);
    await press(REPLACE_LABEL);
    await press(BACK_LABEL);

    expect(mockClear).not.toHaveBeenCalled();
    expect(mockOpenRestore).not.toHaveBeenCalled();
    expect(
      buttons().some(({ textContent }) => textContent === DOWNLOAD_LABEL)
    ).toBe(true);
  });

  it("restores the snapshot loaded by address, not the wallet's that its look found after it", async () => {
    const endLook = holdLook();

    mockLoad.mockImplementation(() => {
      showRestoreList(PUBLIC_LIST);

      return Promise.resolve({
        list: PUBLIC_LIST,
        status: "loaded",
        text: "Loaded.",
      });
    });
    mockPlan.mockResolvedValue(USED_PLAN);
    await open();
    await loadAddress();
    await endLook();
    await press(REPLACE_LABEL);
    await press(DELETE_LABEL);

    expect(mockClear).toHaveBeenCalledTimes(1);
    expect(mockOpenRestore).toHaveBeenCalledTimes(1);
    expect(restoreSnapshot().list).toBe(PUBLIC_LIST);
  });

  it("keeps the snapshot added in Restore files when the wallet's look ends after", async () => {
    const endLook = holdLook();

    mockLoad.mockResolvedValue({
      list: PUBLIC_LIST,
      status: "loaded",
      text: "Loaded.",
    });
    await open();
    await loadAddress();
    await press(ADD_LABEL);
    await endLook();

    expect(mockOpenRestore).toHaveBeenCalledTimes(1);
    expect(restoreSnapshot().list).toBe(PUBLIC_LIST);
  });

  it("says in a notice how many files Replace could not delete, as the dialog closes", async () => {
    mockPlan.mockResolvedValue(USED_PLAN);
    mockClear.mockResolvedValueOnce({ deleted: 1, failed: 1 });
    await open();
    await press(DOWNLOAD_LABEL);
    await press(REPLACE_LABEL);
    await press(DELETE_LABEL);

    expect(getNotices()).toContainEqual(
      expect.objectContaining({
        id: NOT_CLEARED_NOTICE_ID,
        text: notClearedText(1),
      })
    );
    expect(document.body.textContent).not.toContain(notClearedText(1));
  });

  it("goes back to the welcome window on Not now when opened from it, and only closes otherwise", async () => {
    await open("welcome");
    await press("Not now");

    expect(mockShowWelcome).toHaveBeenCalledTimes(1);

    await open();
    await press("Not now");

    expect(mockShowWelcome).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("Your OS snapshot");
  });
});
