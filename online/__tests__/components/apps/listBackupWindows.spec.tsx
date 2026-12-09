import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import FilesToUpdate from "components/apps/FilesToUpdate";
import Settings, { LIST_BACKUP_LABEL } from "components/apps/Settings";
import type * as UseOpenUploadsModule from "components/apps/Uploads/useOpenUploads";
import { STEPS_LABEL } from "components/system/ListBackupSteps";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import {
  BACK_UP_NOW_LABEL,
  BACKUP_NOTE,
  FINISHING_LABEL,
  lastBackupText,
  NOT_BACKED_UP_TEXT,
  TRY_AGAIN_LABEL,
  UPDATE_SNAPSHOT_LABEL,
  useKeptListBackups,
} from "hooks/useListBackup";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import type * as BackUpListModule from "utils/apps/backUpList";
import {
  askedElsewhereText,
  type BackupAskAlone,
  type ListBackupSnapshot,
} from "utils/apps/backUpList";
import type * as ListPointerModule from "utils/apps/listPointer";
import {
  type BackupQuestion,
  backupQuestionText,
  type KeptPointerState,
  PRICE_TIME_LIMIT_TEXT,
} from "utils/apps/listPointer";
import { CURRENT_USER_KEY } from "utils/wallet";


const WALLET = `0x${"ab".repeat(20)}`;
const LIST = "d".repeat(64);
const QUESTION: BackupQuestion = {
  kind: "backup",
  list: { atto: "4000", text: "0.000000000000004 ANT" },
  pointer: { atto: "1000", text: "0.000000000000001 ANT" },
  total: { atto: "5000", text: "0.000000000000005 ANT" },
};
const RUNNING_TEXT = "Reading the OS snapshot saved now…";
const DONE_TEXT = "The file list is backed up: 1 file.";
const CANCELLED = "Saving the OS snapshot was cancelled. Nothing was paid.";

type FakeRun = {
  answers: boolean[];
  askAlone?: BackupAskAlone;
  cancels: number;
  startedBy: string;
};

const NOT_RUNNING: ListBackupSnapshot = {
  agreed: false,
  backups: {},
  running: false,
};
const mockStore: {
  listeners: Set<() => void>;
  state: ListBackupSnapshot;
} = { listeners: new Set(), state: NOT_RUNNING };
const mockRuns: FakeRun[] = [];
const mockWatching = new Map<string, number>();
const mockPlan = { holdAfterPay: false };
const mockNoted: KeptPointerState[] = [];
const KEPT: KeptPointerState = {
  counter: "2",
  files: 4,
  paidAt: 1_760_000_000_000,
  pointer: "c".repeat(64),
  proof: "AQID",
  record: "AQID",
  target: LIST,
  wallet: WALLET,
};
const mockStoreKept = jest.fn(() => Promise.resolve([KEPT]));

const mockPublish = (next: Partial<ListBackupSnapshot>): void => {
  mockStore.state = { ...mockStore.state, ...next };
  mockStore.listeners.forEach((listener) => listener());
};

const mockEnd = (
  text: string,
  ended: ListBackupSnapshot["ended"] = "published"
): void =>
  mockPublish({
    agreed: false,
    ended,
    question: undefined,
    running: false,
    step: undefined,
    text,
  });

const mockStart = (startedBy: string, askAlone?: BackupAskAlone): void => {
  if (mockStore.state.running) return;

  mockRuns.push({ answers: [], askAlone, cancels: 0, startedBy });
  mockPublish({
    agreed: false,
    question: QUESTION,
    running: true,
    startedBy,
    step: "pay",
    text: RUNNING_TEXT,
  });
};

const mockAnswer = (pay: boolean): void => {
  const run = mockRuns.at(-1);

  if (!run || !mockStore.state.question) return;

  run.answers.push(pay);
  mockPublish({ agreed: pay, question: undefined });
  if (!pay) mockEnd(CANCELLED, "cancelled");
  else if (!mockPlan.holdAfterPay) mockEnd(DONE_TEXT);
};

jest.mock<Partial<typeof BackUpListModule>>("utils/apps/backUpList", () => ({
  ...jest.requireActual<typeof BackUpListModule>("utils/apps/backUpList"),
  answerListBackup: (pay: boolean) => mockAnswer(pay),
  cancelListBackup: () => {
    const run = mockRuns.at(-1);

    if (run) run.cancels += 1;
    if (!mockStore.state.agreed) mockAnswer(false);
  },
  listBackupSnapshot: () => mockStore.state,
  noteStoredStates: (stored) => {
    mockNoted.push(...stored);
  },
  serverListBackupSnapshot: () => mockStore.state,
  startListBackup: (startedBy: string, askAlone?: BackupAskAlone) =>
    mockStart(startedBy, askAlone),
  subscribeListBackup: (listener) => {
    mockStore.listeners.add(listener);

    return () => {
      mockStore.listeners.delete(listener);
    };
  },
  watchListBackup: (name: string) => {
    mockWatching.set(name, (mockWatching.get(name) ?? 0) + 1);

    return () => {
      mockWatching.set(name, (mockWatching.get(name) ?? 1) - 1);
    };
  },
}));
jest.mock<Partial<typeof ListPointerModule>>("utils/apps/listPointer", () => ({
  ...jest.requireActual<typeof ListPointerModule>("utils/apps/listPointer"),
  storeKeptPointerStates: () => mockStoreKept(),
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () => ({}),
  useProcess: () =>
    ({}) as unknown as ReturnType<typeof ProcessContext.useProcess>,
  useProcessesActions: () =>
    ({ open: jest.fn(), url: jest.fn() }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({
      readFile: jest.fn(),
      stat: jest.fn(),
    }) as unknown as ReturnType<typeof FileSystemContext.useFileSystemActions>,
}));
jest.mock<Partial<typeof UseOpenUploadsModule>>(
  "components/apps/Uploads/useOpenUploads",
  () => ({ __esModule: true, default: () => jest.fn() })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: () => <img alt="" />,
}));

const StartingDesktop: FC = () => {
  useKeptListBackups();

  return <div />;
};

let container: HTMLDivElement;
let root: Root;

const flush = async (): Promise<void> => {
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );
};

const render = async (window: "files" | "settings"): Promise<void> => {
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        {window === "settings" ? (
          <Settings id="Settings" />
        ) : (
          <FilesToUpdate id="FilesToUpdate" />
        )}
      </ThemeProvider>
    )
  );
  await flush();
};

const buttons = (text: string): HTMLButtonElement[] =>
  [...container.querySelectorAll("button")].filter(
    (element) => element.textContent === text
  );

const button = (text: string): HTMLButtonElement => {
  const [match] = buttons(text);

  if (!match) throw new Error(`No button "${text}"`);

  return match;
};

const question = (): HTMLElement | null =>
  container.querySelector("[role=group][aria-label=Confirm]");

const steps = (): Element | null =>
  container.querySelector(`[aria-label="${STEPS_LABEL}"]`);

const named = (selector: string): (null | string)[] =>
  [...(steps()?.querySelectorAll(selector) ?? [])].map(
    ({ textContent }) => textContent
  );

const click = async (element: HTMLElement): Promise<void> => {
  act(() => element.click());
  await flush();
};

const statusTexts = (): (null | string)[] =>
  [...container.querySelectorAll("[role=status]")].map(
    ({ textContent }) => textContent
  );

describe("the file list's backup in the windows", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(CURRENT_USER_KEY, WALLET);
    mockStore.listeners.clear();
    mockStore.state = NOT_RUNNING;
    mockRuns.length = 0;
    mockWatching.clear();
    mockPlan.holdAfterPay = false;
    mockNoted.length = 0;
    mockStoreKept.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  describe("in Settings", () => {
    it("says nothing was backed up from this browser, then the last backup of the wallet connected", async () => {
      await render("settings");

      expect(container.textContent).toContain(LIST_BACKUP_LABEL);
      expect(container.textContent).toContain(NOT_BACKED_UP_TEXT);

      act(() =>
        mockPublish({
          backups: {
            [WALLET]: {
              at: 1_760_000_000_000,
              files: 3,
              listAddress: LIST,
              pointerAddress: "c".repeat(64),
            },
          },
        })
      );

      expect(container.textContent).toContain(
        lastBackupText({ at: 1_760_000_000_000, files: 3 })
      );
      expect(container.querySelector(`[title="${LIST}"]`)?.textContent).toBe(
        LIST
      );
    });

    it("says Save OS Snapshot until the wallet connected has one saved from this browser, then Update OS Snapshot", async () => {
      await render("settings");

      expect(button(BACK_UP_NOW_LABEL).disabled).toBe(false);

      act(() =>
        mockPublish({
          backups: {
            [WALLET]: {
              at: 1_760_000_000_000,
              files: 3,
              listAddress: LIST,
              pointerAddress: "c".repeat(64),
            },
          },
        })
      );

      expect(button(UPDATE_SNAPSHOT_LABEL).disabled).toBe(false);
    });

    it("puts the price in the window when Save OS Snapshot is pressed: Pay answers yes", async () => {
      await render("settings");
      await click(button(BACK_UP_NOW_LABEL));

      expect(question()?.textContent).toContain(backupQuestionText(QUESTION));
      expect(question()?.textContent).toContain(BACKUP_NOTE);

      await click(button("Pay"));

      expect(mockRuns.map(({ answers }) => answers)).toStrictEqual([[true]]);
      expect(question()).toBeNull();
      expect(statusTexts()).toContain(DONE_TEXT);
    });

    it("brings the price into view as it is asked, so that Pay and Cancel are seen", async () => {
      const scrolled: Element[] = [];

      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        value(this: Element, options?: ScrollIntoViewOptions) {
          if (options?.block === "nearest") scrolled.push(this);
        },
      });

      try {
        await render("settings");
        await click(button(BACK_UP_NOW_LABEL));

        expect(scrolled).toStrictEqual([question()]);
      } finally {
        Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
      }
    });

    it("answers no to the question's Cancel, which ends the backup", async () => {
      await render("settings");
      await click(button(BACK_UP_NOW_LABEL));
      await click(button("Cancel"));

      expect(mockRuns[0].answers).toStrictEqual([false]);
      expect(statusTexts()).toContain(CANCELLED);
      expect(question()).toBeNull();
    });

    it("once Pay is answered, offers no Cancel: the button says Finishing… and stops nothing", async () => {
      mockPlan.holdAfterPay = true;
      await render("settings");
      await click(button(BACK_UP_NOW_LABEL));
      await click(button("Pay"));

      expect(button(FINISHING_LABEL).disabled).toBe(true);
      expect(buttons("Cancel")).toStrictEqual([]);

      act(() => mockEnd(DONE_TEXT));

      expect(statusTexts()).toContain(DONE_TEXT);
      expect(mockRuns[0].cancels).toBe(0);
    });

    it("lists the steps while it runs, the one under way marked and the ones done ticked, and not once it ended", async () => {
      await render("settings");
      await click(button(BACK_UP_NOW_LABEL));

      expect(named("li")).toStrictEqual([
        "Connect",
        "Price",
        "Pay",
        "Upload",
        "Pointer",
      ]);
      expect([named("[aria-current=step]"), named("li.done")]).toStrictEqual([
        ["Pay"],
        ["Connect", "Price"],
      ]);

      act(() => mockPublish({ step: "upload" }));

      expect([named("[aria-current=step]"), named("li.done")]).toStrictEqual([
        ["Upload"],
        ["Connect", "Price", "Pay"],
      ]);

      await click(button("Pay"));

      expect(steps()).toBeNull();
    });

    it("says Try again after a save from this window failed, and starts again from it", async () => {
      await render("settings");
      await click(button(BACK_UP_NOW_LABEL));

      act(() => mockEnd(PRICE_TIME_LIMIT_TEXT, "failed"));

      expect(statusTexts()).toContain(PRICE_TIME_LIMIT_TEXT);
      expect(button(TRY_AGAIN_LABEL).disabled).toBe(false);

      await click(button(TRY_AGAIN_LABEL));

      expect(mockRuns).toHaveLength(2);
      expect(buttons(TRY_AGAIN_LABEL)).toStrictEqual([]);
    });

    it("says where a price asked elsewhere is answered, in place of the last sentence", async () => {
      await render("settings");

      act(() =>
        mockPublish({
          askedIn: "the Files to update window",
          question: QUESTION,
          running: true,
          startedBy: "FilesToUpdate",
          step: "pay",
          text: "Getting the price…",
        })
      );

      expect(statusTexts()).toContain(
        askedElsewhereText("the Files to update window")
      );
      expect(statusTexts()).not.toContain("Getting the price…");
      expect(question()).toBeNull();
    });

    it("waits while a backup runs from elsewhere, and says its sentence", async () => {
      await render("settings");

      act(() => mockPublish({ running: true, text: RUNNING_TEXT }));

      expect(button(BACK_UP_NOW_LABEL).disabled).toBe(true);
      expect(statusTexts()).toContain(RUNNING_TEXT);
      expect(question()).toBeNull();
    });

    it("stops nothing when the window closes: the backup is the store's, its question asked in a notice", async () => {
      await render("settings");
      await click(button(BACK_UP_NOW_LABEL));

      act(() => root.render(<div />));
      await flush();

      expect(mockRuns[0].answers).toStrictEqual([]);
      expect(mockRuns[0].cancels).toBe(0);
      expect(mockRuns[0].askAlone).toBeInstanceOf(Function);
      expect(mockWatching.get("Settings")).toBe(0);
    });

    it("shows a question still unanswered again when the window opens again", async () => {
      await render("settings");
      await click(button(BACK_UP_NOW_LABEL));

      act(() => root.render(<div />));
      await render("settings");

      expect(question()?.textContent).toContain(backupQuestionText(QUESTION));
    });
  });

  describe("as the desktop starts", () => {
    it("stores the backups paid for and not stored, without paying, and notes them", async () => {
      act(() => root.render(<StartingDesktop />));
      await flush();

      expect(mockStoreKept).toHaveBeenCalledTimes(1);
      expect(mockNoted).toStrictEqual([KEPT]);
    });
  });

  describe("in Files to update", () => {
    it("puts the price in the window's footer when Save OS Snapshot is pressed: Pay answers yes", async () => {
      await render("files");
      await click(button(BACK_UP_NOW_LABEL));

      expect(question()?.textContent).toContain(backupQuestionText(QUESTION));
      expect(container.querySelector("footer")?.contains(question())).toBe(
        true
      );

      await click(button("Pay"));

      expect(mockRuns.map(({ answers }) => answers)).toStrictEqual([[true]]);
    });

    it("says the sentence of a backup started there, not of one started elsewhere", async () => {
      await render("files");

      act(() => mockPublish({ running: true, text: RUNNING_TEXT }));

      expect(statusTexts()).not.toContain(RUNNING_TEXT);
      expect(button(BACK_UP_NOW_LABEL).disabled).toBe(true);

      act(() => mockPublish({ running: false, text: undefined }));
      await click(button(BACK_UP_NOW_LABEL));

      expect(statusTexts()).toContain(RUNNING_TEXT);
    });

    it("stops saying its own backup's end once another starts elsewhere", async () => {
      await render("files");
      await click(button(BACK_UP_NOW_LABEL));
      await click(button("Pay"));

      expect(statusTexts()).toContain(DONE_TEXT);

      act(() =>
        mockPublish({ running: true, startedBy: undefined, text: "Elsewhere…" })
      );

      expect(statusTexts()).toStrictEqual([
        expect.not.stringContaining("Elsewhere") as unknown as string,
      ]);
    });
  });
});
