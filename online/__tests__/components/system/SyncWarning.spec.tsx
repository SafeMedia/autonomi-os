import { readFileSync } from "fs";
import { join } from "path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import { takeFilesToChoose } from "components/apps/FilesToUpdate/filesToChoose";
import useOpenFilesToUpdate, {
  FILES_TO_UPDATE_PID,
  type FilesToUpdateOpening,
} from "components/apps/FilesToUpdate/useOpenFilesToUpdate";
import type * as UseOpenFilesToUpdateModule from "components/apps/FilesToUpdate/useOpenFilesToUpdate";
import SyncWarning, {
  removedOnlyTitle,
} from "components/system/Taskbar/SyncWarning";
import StyledTaskbarEntries from "components/system/Taskbar/TaskbarEntries/StyledTaskbarEntries";
import type * as TaskbarContextMenuModule from "components/system/Taskbar/useTaskbarContextMenu";
import type * as ProcessContext from "contexts/process";
import { openProcess } from "contexts/process/functions";
import type * as SessionContext from "contexts/session";
import defaultTheme from "styles/defaultTheme";
import type * as PendingSync from "utils/apps/pendingSync";
import { type PendingFile, type PendingSnapshot } from "utils/apps/pendingSync";


const DESKTOP = "/Users/Public/Desktop";
const OFFICIAL_MARK = readFileSync(
  join(process.cwd(), "icons/custom/autonomi_official_mark.svg"),
  "utf8"
);

const officialMark = (attribute: string): string | undefined =>
  new RegExp(` ${attribute}="([^"]+)"`).exec(OFFICIAL_MARK)?.[1];

const mockListeners = new Set<() => void>();
let mockSnapshot: PendingSnapshot;
const mockOpenFilesToUpdate = jest.fn();
const mockOpen = jest.fn();
const mockArgument = jest.fn();
const mockMinimize = jest.fn();
const mockSetForegroundId = jest.fn();
const mockProcessesRef: { current: Record<string, object> } = { current: {} };
const mockRealOpener = { value: false };

jest.mock<Partial<typeof PendingSync>>("utils/apps/pendingSync", () => {
  const { changedFilesOf, sameFiles } = jest.requireActual<typeof PendingSync>(
    "utils/apps/pendingSync"
  );

  return {
    changedFilesOf,
    pendingSnapshot: () => mockSnapshot,
    sameFiles,
    serverPendingSnapshot: () => mockSnapshot,
    subscribePending: (listener: () => void) => {
      mockListeners.add(listener);

      return () => {
        mockListeners.delete(listener);
      };
    },
  };
});
jest.mock<Partial<typeof UseOpenFilesToUpdateModule>>(
  "components/apps/FilesToUpdate/useOpenFilesToUpdate",
  () => {
    const actual = jest.requireActual<typeof UseOpenFilesToUpdateModule>(
      "components/apps/FilesToUpdate/useOpenFilesToUpdate"
    );

    return {
      ...actual,
      __esModule: true,
      default: () =>
        mockRealOpener.value ? actual.default() : mockOpenFilesToUpdate,
    };
  }
);
jest.mock<Partial<typeof TaskbarContextMenuModule>>(
  "components/system/Taskbar/useTaskbarContextMenu",
  () => ({
    __esModule: true,
    default: () => ({}) as ReturnType<typeof TaskbarContextMenuModule.default>,
  })
);
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () =>
    mockProcessesRef.current as unknown as ReturnType<
      typeof ProcessContext.getProcesses
    >,
  useProcessesActions: () =>
    ({
      argument: mockArgument,
      minimize: mockMinimize,
      open: mockOpen,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({
      setForegroundId: mockSetForegroundId,
    }) as unknown as ReturnType<typeof SessionContext.useSessionActions>,
}));

const filesOf = (...sizes: number[]): PendingFile[] =>
  sizes.map((size, index) => ({
    mtimeMs: 1000 - index,
    path: `${DESKTOP}/file ${index}.txt`,
    size,
    state: "changed",
  }));

const localFilesOf = (...sizes: number[]): PendingFile[] =>
  sizes.map((size, index) => ({
    mtimeMs: 500 - index,
    path: `${DESKTOP}/local ${index}.txt`,
    size,
    state: "notUploaded",
  }));

const list = (files: PendingFile[], removed: string[] = []): void => {
  mockSnapshot = {
    files,
    leftOut: [],
    partial: false,
    removed,
    scanned: true,
    scanning: false,
  };
  act(() => mockListeners.forEach((listener) => listener()));
};

let container: HTMLDivElement;
let root: Root;

const render = (element: React.ReactElement): void => {
  act(() =>
    root.render(<ThemeProvider theme={defaultTheme}>{element}</ThemeProvider>)
  );
};

const warning = (): HTMLButtonElement | null =>
  container.querySelector("button");

const show = (): void => render(<SyncWarning clockWidth={70} hasAI={false} />);

const Opener = ({
  onReady,
}: {
  onReady: (open: (what?: FilesToUpdateOpening) => void) => void;
}): React.ReactElement => {
  onReady(useOpenFilesToUpdate());

  return <span />;
};

describe("the files to update, on the taskbar", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    mockSnapshot = {
      files: [],
      leftOut: [],
      partial: false,
      removed: [],
      scanned: true,
      scanning: false,
    };
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    mockProcessesRef.current = {};
    mockRealOpener.value = false;
    jest.clearAllMocks();
  });

  describe("the taskbar's warning of the files to update", () => {
    it("is not there while no file is to be updated", () => {
      show();

      expect(warning()).toBeNull();
      expect(container.innerHTML).toBe("");
    });

    it("shows Autonomi's mark, as Autonomi draws it, at 20 px, and the count, and says on hover how many files have changed since their upload", () => {
      mockSnapshot.files = filesOf(10, 20);
      show();

      const mark = warning()?.querySelector("svg");

      expect(warning()?.textContent).toBe("2");
      expect(warning()?.title).toBe(
        "2 files have changed since they were uploaded"
      );
      expect(warning()?.getAttribute("aria-label")).toBe(warning()?.title);
      expect([
        mark?.querySelector("path")?.getAttribute("d"),
        mark?.querySelector("path")?.getAttribute("fill-rule"),
        mark?.getAttribute("viewBox"),
        mark?.getAttribute("fill"),
      ]).toStrictEqual([
        officialMark("d"),
        officialMark("fill-rule"),
        officialMark("viewBox"),
        "#FF3355",
      ]);
      expect([
        mark?.getAttribute("width"),
        mark?.getAttribute("height"),
        mark?.getAttribute("aria-hidden"),
        officialMark("fill"),
      ]).toStrictEqual(["20", "20", "true", "#FF3355"]);
    });

    it("says it of one file in the singular", () => {
      mockSnapshot.files = filesOf(10);
      show();

      expect(warning()?.title).toBe("1 file has changed since it was uploaded");
    });

    it("counts only the files changed since their upload: a file only in this OS keeps its badge, but is nothing to update, and alone draws no warning", () => {
      mockSnapshot.files = localFilesOf(10, 20);
      show();

      expect(warning()).toBeNull();

      list([...filesOf(10), ...localFilesOf(20, 30)]);

      expect(warning()?.textContent).toBe("1");
      expect(warning()?.title).toBe("1 file has changed since it was uploaded");
    });

    it("counts only the files the network takes: an empty one alone draws no warning", () => {
      mockSnapshot.files = filesOf(0, 2);
      show();

      expect(warning()).toBeNull();

      list(filesOf(0, 2, 3, 1_000_000_001));

      expect(warning()?.textContent).toBe("1");
    });

    it("shows 99+ past 99 files, with the exact number on hover", () => {
      mockSnapshot.files = filesOf(...Array.from({ length: 150 }, () => 10));
      show();

      expect(warning()?.textContent).toBe("99+");
      expect(warning()?.title).toBe(
        "150 files have changed since they were uploaded"
      );
    });

    it("follows the list: it comes with the first file and goes with the last", () => {
      show();
      list(filesOf(10, 20, 30));

      expect(warning()?.textContent).toBe("3");

      list([]);

      expect(warning()).toBeNull();
    });

    it("stays, with no count, while files removed from the list are all that is left, so that the window that lists them can be opened", () => {
      show();
      list([], [`${DESKTOP}/a.txt`, `${DESKTOP}/b.txt`]);

      expect(warning()?.querySelector("span")).toBeNull();
      expect(warning()?.getAttribute("aria-label")).toBe(removedOnlyTitle(2));

      act(() => warning()?.click());

      expect(mockOpenFilesToUpdate).toHaveBeenCalledWith();
    });

    it("opens the Files to update window when pressed", () => {
      mockSnapshot.files = filesOf(10);
      show();
      act(() => warning()?.click());

      expect(mockOpenFilesToUpdate).toHaveBeenCalledWith();
    });

    it("is a button the keyboard reaches, as the clock is", () => {
      mockSnapshot.files = filesOf(10);
      show();

      expect(warning()?.type).toBe("button");
      expect(warning()?.tabIndex).toBe(0);
    });

    it("is left of the Settings gear, which is left of the clock and of the AI button where there is one", () => {
      mockSnapshot.files = filesOf(10);
      render(<SyncWarning clockWidth={70} hasAI />);

      expect(getComputedStyle(warning() as HTMLElement).right).toBe(
        "calc(160px)"
      );
    });
  });

  describe("the running applications on the taskbar", () => {
    it("leave the warning room while it is there, and only then, and the gear always", () => {
      render(
        <>
          <StyledTaskbarEntries
            $clockWidth={70}
            $hasAI={false}
            $hasSyncWarning
            $isSignedIn
          />
          <StyledTaskbarEntries $clockWidth={70} $hasAI={false} $isSignedIn />
        </>
      );

      const [withWarning, without] = [...container.querySelectorAll("ol")];

      expect(getComputedStyle(withWarning).right).toBe("calc(168px)");
      expect(getComputedStyle(without).right).toBe("calc(120px)");
    });
  });

  describe("opening the Files to update window", () => {
    let openFilesToUpdate: (what?: FilesToUpdateOpening) => void;

    beforeEach(() => {
      jest.useFakeTimers();
      mockRealOpener.value = true;
      render(
        <Opener
          onReady={(open) => {
            openFilesToUpdate = open;
          }}
        />
      );
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("opens it when none is open", () => {
      openFilesToUpdate();

      expect(mockOpen).toHaveBeenCalledWith(FILES_TO_UPDATE_PID);
      expect(mockSetForegroundId).not.toHaveBeenCalled();
    });

    it("opens it with a file chosen, handed over, not as its url", () => {
      openFilesToUpdate(`${DESKTOP}/notes.txt`);

      expect(mockOpen).toHaveBeenCalledWith(FILES_TO_UPDATE_PID);
      expect(takeFilesToChoose()).toStrictEqual([`${DESKTOP}/notes.txt`]);
    });

    it.each<[string, FilesToUpdateOpening | undefined]>([
      ["no file", undefined],
      ["a file", `${DESKTOP}/notes.txt`],
      ["files", [`${DESKTOP}/a.txt`, `${DESKTOP}/b.txt`]],
      ["the OS snapshot to save", { snapshot: true }],
    ])("opens it with %s under the one id FilesToUpdate", (_label, what) => {
      openFilesToUpdate(what);

      const [[id, args]] = mockOpen.mock.calls as [string, object?][];

      expect(Object.keys(openProcess(id, args ?? {})({}))).toStrictEqual([
        FILES_TO_UPDATE_PID,
      ]);
      expect(FILES_TO_UPDATE_PID).toBe("FilesToUpdate");
    });

    it("opens it for several files to choose, handed over with no path in its id", () => {
      openFilesToUpdate([`${DESKTOP}/a.txt`, `${DESKTOP}/b.txt`]);

      expect(mockOpen).toHaveBeenCalledWith(FILES_TO_UPDATE_PID);
      expect(takeFilesToChoose()).toStrictEqual([
        `${DESKTOP}/a.txt`,
        `${DESKTOP}/b.txt`,
      ]);
    });

    it("opens it to save the OS snapshot by its argument, no file handed over", () => {
      openFilesToUpdate({ snapshot: true });

      expect(mockOpen).toHaveBeenCalledWith(FILES_TO_UPDATE_PID, {
        snapshot: true,
      });
      expect(takeFilesToChoose()).toBeUndefined();
    });

    it("tells a running one to save the OS snapshot at once (its argument set), then brings it to the front", () => {
      mockProcessesRef.current = { [FILES_TO_UPDATE_PID]: { minimized: true } };
      openFilesToUpdate({ snapshot: true });

      expect(mockArgument).toHaveBeenCalledWith(
        FILES_TO_UPDATE_PID,
        "snapshot",
        true
      );

      act(() => jest.runAllTimers());

      expect(mockMinimize).toHaveBeenCalledWith(FILES_TO_UPDATE_PID);
      expect(mockSetForegroundId).toHaveBeenCalledWith(FILES_TO_UPDATE_PID);
      expect(mockOpen).not.toHaveBeenCalled();
    });

    it("brings a running one back from the taskbar and to the front, once the click is over", () => {
      mockProcessesRef.current = { [FILES_TO_UPDATE_PID]: { minimized: true } };
      openFilesToUpdate();

      expect(mockSetForegroundId).not.toHaveBeenCalled();

      act(() => jest.runAllTimers());

      expect(mockMinimize).toHaveBeenCalledWith(FILES_TO_UPDATE_PID);
      expect(mockSetForegroundId).toHaveBeenCalledWith(FILES_TO_UPDATE_PID);
      expect(mockOpen).not.toHaveBeenCalled();
    });

    it("gives a running one the file to choose at once, then brings it to the front", () => {
      const running = `${FILES_TO_UPDATE_PID}__${DESKTOP}/old.txt`;

      mockProcessesRef.current = { [running]: {} };
      openFilesToUpdate(`${DESKTOP}/notes.txt`);

      expect(takeFilesToChoose()).toStrictEqual([`${DESKTOP}/notes.txt`]);

      act(() => jest.runAllTimers());

      expect(mockSetForegroundId).toHaveBeenCalledWith(running);
      expect(mockOpen).not.toHaveBeenCalled();
    });

    it("opens a new one for a window that is closing", () => {
      mockProcessesRef.current = { [FILES_TO_UPDATE_PID]: { closing: true } };
      openFilesToUpdate();

      expect(mockOpen).toHaveBeenCalledWith(FILES_TO_UPDATE_PID);
    });
  });
});
