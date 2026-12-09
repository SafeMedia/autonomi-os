import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import AutonomiFilesCount, {
  COUNTING_TEXT,
} from "components/system/Taskbar/Files/AutonomiFilesCount";
import type * as FileSync from "utils/apps/fileSync";
import { type SyncRecord, type SyncSnapshot } from "utils/apps/fileSync";


const recordAt = (path: string): SyncRecord => ({
  address: "a".repeat(64),
  blake3: "b".repeat(64),
  contentType: "text/plain",
  mtimeMs: 1,
  name: path.split("/").pop() ?? path,
  path,
  size: 1,
  uploadedAt: 1,
});

const mockSync: { snapshot: SyncSnapshot } = {
  snapshot: { loaded: false, records: new Map() },
};
const mockLoad = jest.fn(() => Promise.resolve());

jest.mock<Partial<typeof FileSync>>("utils/apps/fileSync", () => ({
  ...jest.requireActual<typeof FileSync>("utils/apps/fileSync"),
  loadSyncRecords: () => mockLoad(),
  serverSyncSnapshot: () => mockSync.snapshot,
  subscribeSync: () => () => {
    // empty
  },
  syncSnapshot: () => mockSync.snapshot,
}));

let container: HTMLDivElement;
let root: Root;

const render = (): void => {
  act(() => root.render(<AutonomiFilesCount />));
};

describe("the Account panel's count of the files on Autonomi", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockLoad.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("is the number of this OS's sync records, read again as the panel opens", () => {
    mockSync.snapshot = {
      loaded: true,
      records: new Map(
        ["/Users/Public/Desktop/TEST.txt", "/Users/Public/Documents/a.pdf"].map(
          (path) => [path, recordAt(path)]
        )
      ),
    };
    render();

    expect(container.textContent).toBe("2");
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("says it is counting until the records are read", () => {
    mockSync.snapshot = { loaded: false, records: new Map() };
    render();

    expect(container.textContent).toBe(COUNTING_TEXT);
  });
});
