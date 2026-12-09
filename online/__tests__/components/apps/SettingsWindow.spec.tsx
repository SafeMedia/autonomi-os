import { readFileSync } from "fs";
import { join } from "path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  confirmText,
  installProgressText,
  NO_MODELS_TEXT,
} from "components/apps/AppStore/modelText";
import type * as ModelStoreModule from "components/apps/AppStore/useModelStore";
import {
  type ModelRow,
  type ModelStore,
} from "components/apps/AppStore/useModelStore";
import { LOOKING_FOR_SNAPSHOT_TEXT } from "components/apps/FilesToUpdate/usePendingFiles";
import { CREDITS_PATH } from "components/apps/Marked/config";
import Settings, {
  ANT_BUILT_IN_HELP,
  ANT_BUILT_IN_LABEL,
  ANT_CHIP_HELP,
  ANT_CHIP_LABEL,
  ANT_DOCS_HELP,
  ANT_DOCS_LABEL,
  ANT_FILES_HELP,
  ANT_FILES_LABEL,
  ANT_HELP_HELP,
  ANT_HELP_LABEL,
  ANT_INTRO_TEXT,
  ANT_ON_HELP,
  ANT_ON_LABEL,
  antDocsLabel,
  ASK_HELP,
  ASK_LABEL,
  BACKUP_HELP,
  BACKUP_LABEL,
  CHAT_KEPT_TEXT,
  CLEAR_CHATS_LABEL,
  CLEAR_INDEX_LABEL,
  CLEAR_INDEX_QUESTION,
  CLEAR_RECORDS_LABEL,
  clearRecordsQuestion,
  CONNECTIONS_LABEL,
  INSTALL_FROM_STORE_LABEL,
  KEEP_MODEL_LABEL,
  KNOWLEDGE_HEADING,
  KNOWLEDGE_STORAGE_TEXT,
  MODELS_BUTTON_LABEL,
  MODELS_HELP,
  NEW_UPLOADS_HELP,
  NEW_UPLOADS_LABEL,
  NO_BUILT_IN_TEXT,
  NO_CHAT_KEPT_TEXT,
  NO_INCOMING_TEXT,
  NO_WALLET_TEXT,
  OPEN_APPS_TEXT,
  PENDING_TEXT,
  PERSISTENCE_BUTTON_LABEL,
  PERSISTENCE_TEXT,
  PRIVACY_TEXT,
  REBUILD_INDEX_LABEL,
  RELOAD_LABEL,
  REMEMBER_CHATS_HELP,
  REMEMBER_CHATS_LABEL,
  REMOVE_MODEL_LABEL,
  SCOPE_TEXT,
  SHARE_BUTTON_LABEL,
  SHARE_HELP,
  SNAPSHOT_SAVE_HELP,
  SNAPSHOT_STEP_TEXT,
  VERSIONS_HELP,
  VERSIONS_LABEL,
  YOUR_FILES_BUTTON_LABEL,
} from "components/apps/Settings";
import { askForSettingsSection } from "components/apps/Settings/sections";
import {
  CHATS_STORAGE_KEY,
  isChatKept,
  keepChat,
} from "components/system/Taskbar/AI/chats";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import { BACK_UP_NOW_LABEL } from "hooks/useListBackup";
import type * as WindowAIModule from "hooks/useWindowAI";
import defaultTheme from "styles/defaultTheme";
import type * as BackUpListModule from "utils/apps/backUpList";
import {
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  syncSnapshot,
} from "utils/apps/fileSync";
import { type ModelManifest } from "utils/apps/modelPack";
import type * as PendingSync from "utils/apps/pendingSync";
import { type PendingSnapshot } from "utils/apps/pendingSync";
import type * as StorageOverviewModule from "utils/apps/storageOverview";
import { type StorageOverview } from "utils/apps/storageOverview";
import type * as AntIndexModule from "utils/assistant";
import type * as AntDocsModule from "utils/assistant/docs";
import { type AntDocsSnapshot } from "utils/assistant/docs";
import { PACKAGE_DATA } from "utils/constants";
import type * as ReloadOs from "utils/reloadOs";
import {
  DEFAULT_SETTINGS,
  getSettings,
  loadSettings,
  resetSettings,
  type Settings as SettingsType,
} from "utils/settings";
import type * as Wallet from "utils/wallet";
import { AUTH_CHANGE_EVENT, CURRENT_USER_KEY } from "utils/wallet";


const USER = `0x${"5".repeat(40)}`;
const DOCS = "/Users/Public/Documents";

const mockOpen = jest.fn();
const mockStartListBackup = jest.fn<void, [startedBy: string]>();
let mockPending: PendingSnapshot;
const mockPendingListeners = new Set<() => void>();
let mockSettling: Promise<void>;
const mockOverview = jest.fn<Promise<StorageOverview>, []>();
const mockConnectWallet = jest.fn<Promise<string>, []>();
const mockReloadOs = jest.fn<void, []>();
const OFF_INDEX: AntIndexModule.AntIndexSnapshot = {
  bytes: 0,
  cancelled: false,
  files: 0,
  partial: false,
  passages: 0,
  status: "off",
};
const mockAntIndex: { snapshot: AntIndexModule.AntIndexSnapshot } = {
  snapshot: OFF_INDEX,
};
const mockCancelScan = jest.fn<void, []>();
const mockClearIndex = jest.fn<Promise<void>, []>(() => Promise.resolve());
const mockRebuildIndex = jest.fn<void, []>();
const SNAPSHOT: AntDocsSnapshot = {
  date: "2026-11-04",
  includedBy: { "developers.autonomi.com": "project decision 2026-11-10" },
  licences: {
    "docs.autonomi.com": "Apache-2.0 OR MIT",
    "github.com/WithAutonomi/skills": "MIT OR Apache-2.0",
  },
  sources: [
    "docs.autonomi.com",
    "developers.autonomi.com",
    "github.com/WithAutonomi/skills",
  ],
};
const mockSnapshot = jest.fn<Promise<AntDocsSnapshot | undefined>, []>(() =>
  Promise.resolve(SNAPSHOT)
);

const mockWindowAI: { current: Availability } = { current: "unavailable" };

jest.mock<Partial<typeof WindowAIModule>>("hooks/useWindowAI", () => ({
  ...jest.requireActual<typeof WindowAIModule>("hooks/useWindowAI"),
  useWindowAI: () => mockWindowAI.current,
}));

const mockModelStore: { current: ModelStore } = {
  current: {} as ModelStore,
};

jest.mock<Partial<typeof ModelStoreModule>>(
  "components/apps/AppStore/useModelStore",
  () => ({ __esModule: true, default: () => mockModelStore.current })
);
const mockFs = {
  updateFolder: jest.fn(() => Promise.resolve()),
  writeFile: jest.fn<Promise<boolean>, [string, Buffer, boolean?]>(() =>
    Promise.resolve(true)
  ),
};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  ...jest.requireActual<typeof FileSystemContext>("contexts/fileSystem"),
  useFileSystemActions: () =>
    mockFs as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () => ({}),
  useProcessesActions: () =>
    ({ open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof PendingSync>>("utils/apps/pendingSync", () => {
  const { changedFilesOf, sameFiles } = jest.requireActual<typeof PendingSync>(
    "utils/apps/pendingSync"
  );

  return {
    changedFilesOf,
    pendingSettled: () => mockSettling,
    pendingSnapshot: () => mockPending,
    sameFiles,
    serverPendingSnapshot: () => mockPending,
    subscribePending: (listener: () => void) => {
      mockPendingListeners.add(listener);

      return () => {
        mockPendingListeners.delete(listener);
      };
    },
  };
});
jest.mock<Partial<typeof BackUpListModule>>("utils/apps/backUpList", () => ({
  ...jest.requireActual<typeof BackUpListModule>("utils/apps/backUpList"),
  startListBackup: (startedBy: string) => mockStartListBackup(startedBy),
}));
jest.mock<typeof StorageOverviewModule>("utils/apps/storageOverview", () => ({
  readStorageOverview: () => mockOverview(),
}));
jest.mock<typeof AntIndexModule>("utils/assistant", () => ({
  ...jest.requireActual<typeof AntIndexModule>("utils/assistant"),
  cancelAntIndexScan: () => mockCancelScan(),
  clearAntIndex: () => mockClearIndex(),
  rebuildAntIndex: () => mockRebuildIndex(),
  useAntIndex: () => mockAntIndex.snapshot,
}));
jest.mock<Partial<typeof AntDocsModule>>("utils/assistant/docs", () => ({
  antDocsSnapshot: () => mockSnapshot(),
}));
jest.mock<typeof ReloadOs>("utils/reloadOs", () => ({
  reloadOs: () => mockReloadOs(),
}));
jest.mock<typeof Wallet>("utils/wallet", () => ({
  ...jest.requireActual<typeof Wallet>("utils/wallet"),
  connectWallet: () => mockConnectWallet(),
}));

const recordOf = (name: string): Parameters<typeof recordUploaded>[0] => ({
  address: "ab".repeat(32),
  blake3: "cd".repeat(32),
  contentType: "text/plain",
  mtimeMs: 1_760_000_000_000,
  name,
  path: `${DOCS}/${name}`,
  size: 10,
  uploadedAt: 1_760_000_000_001,
});

const connectsAs = (address: string) => (): Promise<string> => {
  localStorage.setItem(CURRENT_USER_KEY, address);
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));

  return Promise.resolve(address);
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

const render = async (): Promise<void> => {
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <Settings id="Settings" />
      </ThemeProvider>
    )
  );
  await flush();
};

const tabs = (): HTMLButtonElement[] => [
  ...container.querySelectorAll<HTMLButtonElement>("[role=tab]"),
];

const pane = (): HTMLElement =>
  container.querySelector("[role=tabpanel]") as HTMLElement;

const valuesOf = (className: string): string[] =>
  [...pane().querySelectorAll(`.value.${className}`)].map(
    ({ textContent }) => textContent ?? ""
  );

const heading = (): null | string | undefined =>
  pane().querySelector("h2")?.textContent;

const button = (text: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) => element.textContent === text
  );

  if (!match) throw new Error(`No button "${text}"`);

  return match;
};

const switchOf = (name: string): HTMLButtonElement => {
  const match = [
    ...container.querySelectorAll<HTMLButtonElement>("[role=switch]"),
  ].find(
    (element) =>
      document.querySelector(
        `[id="${element.getAttribute("aria-labelledby") ?? ""}"]`
      )?.textContent === name
  );

  if (!match) throw new Error(`No switch "${name}"`);

  return match;
};

const helpOf = (element: Element): null | string | undefined =>
  document.querySelector(
    `[id="${element.getAttribute("aria-describedby") ?? ""}"]`
  )?.textContent;

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await flush();
};

const press = async (key: string): Promise<void> => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key })
    );
  });
  await flush();
};

const recordsCount = (): null | string | undefined =>
  pane().querySelector(".count")?.textContent;

const confirmGroup = (): HTMLElement | null =>
  container.querySelector("[role=group][aria-label=Confirm]");

const GB = 1024 ** 3;

const modelRow = (
  id: string,
  name: string,
  bytes: number,
  installedAt?: number
): ModelRow => {
  const files: ModelManifest["files"] = [
    {
      address: "a".repeat(64),
      path: "weights.bin",
      sha256: "1".repeat(64),
      size: bytes,
    },
  ];
  const manifest = {
    engine: { vramMB: 2560 },
    files,
    id,
    licence: "Apache-2.0",
    name,
    totalBytes: bytes,
  } as ModelManifest;

  return {
    listed: true,
    missing: 0,
    pack: { fingerprint: "fp", manifest, publisherKey: "key" },
    ...(installedAt !== undefined && {
      record: {
        done: ["weights.bin"],
        id,
        installedAt,
        kind: "model",
        manifest,
        publisherKey: "key",
        startedAt: 1,
        updatedAt: 1,
      },
    }),
  };
};

const IN_USE = modelRow(
  "qwen2.5-3b-instruct",
  "Qwen2.5 3B Instruct",
  2 * GB,
  Date.UTC(2026, 10, 2)
);
const OTHER_INSTALLED = modelRow(
  "qwen2.5-1.5b-instruct",
  "Qwen2.5 1.5B Instruct",
  GB,
  Date.UTC(2026, 10, 3)
);
const LISTED = modelRow("llama-3.2-3b", "Llama 3.2 3B", 2 * GB);

const storeWith = (
  rows: ModelRow[],
  more: Partial<ModelStore> = {}
): ModelStore =>
  ({
    ask: jest.fn(),
    cancelQuestion: jest.fn(),
    confirm: jest.fn(() => Promise.resolve()),
    installState: {},
    loading: false,
    rows,
    use: jest.fn(),
    usedId: IN_USE.pack.manifest.id,
    ...more,
  }) as unknown as ModelStore;

const modelLines = (): string[] =>
  [...pane().querySelectorAll(".ant-model .label")].map(
    ({ textContent }) => textContent ?? ""
  );

const rowButton = (index: number, text: string): HTMLButtonElement => {
  const row = pane().querySelectorAll(".ant-model").item(index);

  return [...(row?.querySelectorAll("button") ?? [])].find(
    ({ textContent }) => textContent === text
  ) as HTMLButtonElement;
};

const ALL_OFF: SettingsType = {
  ...DEFAULT_SETTINGS,
  askToUploadAfterChange: false,
  askToUploadAsked: false,
  backUpListAfterUpload: false,
};

const levels = (): [string, boolean][] =>
  [...pane().querySelectorAll<HTMLLabelElement>(".connections label")].map(
    (row) => [
      row.textContent ?? "",
      Boolean(row.querySelector("input")?.checked),
    ]
  );
const choose = async (index: number): Promise<void> => {
  const radio = pane().querySelectorAll<HTMLInputElement>(
    ".connections input[type=radio]"
  )[index];

  act(() => radio.click());
  await flush();
};
const pending = (): HTMLElement | null =>
  pane().querySelector(".pending[role=status]");

const folders = (): [string, boolean][] =>
  [...pane().querySelectorAll<HTMLLabelElement>(".folders label")].map(
    (row) => [
      row.textContent ?? "",
      Boolean(row.querySelector("input")?.checked),
    ]
  );

const downloads = (): HTMLInputElement =>
  pane().querySelectorAll<HTMLInputElement>(".folders input")[2];

const status = (): null | string | undefined =>
  pane().querySelector(".ant-status")?.textContent;

const showAnt = async (): Promise<void> => {
  await render();
  await click(tabs()[1]);
};

const newUploadWays = (): [string, boolean][] =>
  [...pane().querySelectorAll<HTMLLabelElement>(".new-uploads label")].map(
    (row) => [
      row.textContent ?? "",
      Boolean(row.querySelector("input")?.checked),
    ]
  );

const versions = (): [string, boolean][] =>
  [...pane().querySelectorAll<HTMLLabelElement>(".versions label")].map(
    (row) => [
      row.textContent ?? "",
      Boolean(row.querySelector("input")?.checked),
    ]
  );

const fileOf = (
  state: "changed" | "notUploaded",
  size = 10
): PendingSnapshot["files"][number] => ({
  mtimeMs: 1_760_000_000_000,
  path: `${DOCS}/${state}.txt`,
  size,
  state,
});

describe("the Settings window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(async () => {
    const records = new Map<string, string>();

    mockPending = {
      files: [],
      leftOut: [],
      partial: false,
      removed: [],
      scanned: true,
      scanning: false,
    };
    mockSettling = Promise.resolve();
    mockOverview.mockResolvedValue({});
    mockAntIndex.snapshot = OFF_INDEX;
    mockModelStore.current = storeWith([]);
    mockWindowAI.current = "unavailable";
    sessionStorage.clear();
    localStorage.clear();
    setSyncStorage({
      exists: (path) => Promise.resolve(records.has(path)),
      mkdirRecursive: () => Promise.resolve(),
      readFile: (path) =>
        records.has(path)
          ? Promise.resolve(Buffer.from(records.get(path) ?? ""))
          : Promise.reject(new Error("ENOENT")),
      updateFolder: () => Promise.resolve(),
      writeFile: (path, data) => {
        records.set(path, data.toString());

        return Promise.resolve(true);
      },
    });
    await act(() => loadSyncRecords());
    act(() => loadSettings({}));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    act(() => {
      resetSyncRecords();
      resetSettings();
    });
    localStorage.clear();
    jest.clearAllMocks();
  });

  describe("as a window of the OS", () => {
    it("is one window, titled Settings, with its gear, 620 by 480", () => {
      expect(processDirectory.Settings).toMatchObject({
        defaultSize: { height: 480, width: 620 },
        icon: "/System/Icons/settings.webp",
        singleton: true,
        title: "Settings",
      });
    });

    it("has its own entry in the Start Menu", () => {
      const shortcut = readFileSync(
        join(process.cwd(), "public/Users/Public/Start Menu/Settings.url"),
        "utf8"
      );

      expect(shortcut).toMatch(/^BaseURL=Settings\r?$/m);
      expect(shortcut).toMatch(
        /^IconFile=\/System\/Icons\/settings\.webp\r?$/m
      );
    });

    it("has its sections in a column, Autonomi first and chosen", async () => {
      await render();

      const list = container.querySelector("[role=tablist]");

      expect(tabs().map(({ textContent }) => textContent)).toStrictEqual([
        "Autonomi",
        "Ant",
        "Network",
        "Storage",
        "About",
      ]);
      expect(list?.getAttribute("aria-orientation")).toBe("vertical");
      expect(
        tabs().map((tab) => tab.getAttribute("aria-selected"))
      ).toStrictEqual(["true", "false", "false", "false", "false"]);
      expect(pane().getAttribute("aria-labelledby")).toBe(tabs()[0].id);
      expect(heading()).toBe("Autonomi");
    });

    it("goes to a section by a click, and between them with the arrow keys, Home and End", async () => {
      await render();
      await click(tabs()[4]);

      const clicked = heading();

      act(() => tabs()[4].focus());
      await press("ArrowDown");

      const wrapped = [heading(), document.activeElement === tabs()[0]];

      await press("ArrowUp");
      await press("ArrowUp");

      const up = heading();

      await press("End");

      const end = heading();

      await press("Home");

      expect([clicked, wrapped, up, end, heading()]).toStrictEqual([
        "About",
        ["Autonomi", true],
        "Storage",
        "About",
        "Autonomi",
      ]);
      expect(tabs().map(({ tabIndex }) => tabIndex)).toStrictEqual([
        0, -1, -1, -1, -1,
      ]);
    });
  });

  describe("the Autonomi section", () => {
    it("does not ask to upload after each change at first, and says why batching costs less", async () => {
      await render();

      const ask = switchOf(ASK_LABEL);

      expect(ask.getAttribute("aria-checked")).toBe("false");
      expect(helpOf(ask)).toBe(
        "Off: files you change are listed in Files to update, where you can upload several at once. Each upload is a separate payment, so uploading several together costs less."
      );
      expect(helpOf(ask)).toBe(ASK_HELP);
    });

    it("asks after each change once switched on, which also answers the first-time question; off again keeps that answer", async () => {
      await render();
      await click(switchOf(ASK_LABEL));

      const on = { ...getSettings() };
      const shown = switchOf(ASK_LABEL).getAttribute("aria-checked");

      await click(switchOf(ASK_LABEL));

      expect(on).toStrictEqual({
        ...ALL_OFF,
        askToUploadAfterChange: true,
        askToUploadAsked: true,
      });
      expect(shown).toBe("true");
      expect(getSettings()).toStrictEqual({
        ...ALL_OFF,
        askToUploadAsked: true,
      });
    });

    it("backs up the file list after each upload once switched on, off at first, saying what it costs", async () => {
      await render();

      const backUp = switchOf(BACKUP_LABEL);
      const before = backUp.getAttribute("aria-checked");

      await click(backUp);

      expect(before).toBe("false");
      expect(helpOf(backUp)).toBe(
        "Keeps your OS snapshot on the network up to date, so a new browser can load it from your wallet. Each update is a small payment."
      );
      expect(helpOf(backUp)).toBe(BACKUP_HELP);
      expect(getSettings()).toStrictEqual({
        ...ALL_OFF,
        backUpListAfterUpload: true,
      });
    });

    it("changes no setting before the session has been read", async () => {
      act(() => resetSettings());
      await render();

      expect(switchOf(ASK_LABEL).disabled).toBe(true);
      expect(switchOf(BACKUP_LABEL).disabled).toBe(true);
    });

    it("says no wallet is connected, and Connect connects one through the wallet's window, then shows its address", async () => {
      mockConnectWallet.mockImplementation(connectsAs(USER));
      await render();

      const before = pane().textContent;

      await click(button("Connect"));

      expect(before).toContain(NO_WALLET_TEXT);
      expect(mockConnectWallet).toHaveBeenCalledTimes(1);
      expect(pane().querySelector(".address")?.textContent).toBe(USER);
      expect(pane().textContent).not.toContain("Connect");
    });

    it("says why the wallet did not connect, and Connect can be pressed again", async () => {
      mockConnectWallet.mockRejectedValue(
        new Error("The connection request was rejected.")
      );
      await render();
      await click(button("Connect"));

      expect(pane().querySelector("[role=alert]")?.textContent).toBe(
        "The connection request was rejected."
      );
      expect(button("Connect").disabled).toBe(false);
      expect(pane().textContent).toContain(NO_WALLET_TEXT);
    });

    it("counts the uploaded files whose address the OS keeps; with none, there is nothing to clear", async () => {
      await render();

      const none = [recordsCount(), button(CLEAR_RECORDS_LABEL).disabled];

      await act(() => recordUploaded(recordOf("a.txt")));

      const one = recordsCount();

      await act(() => recordUploaded(recordOf("b.txt")));

      expect(none).toStrictEqual(["None", true]);
      expect([one, recordsCount()]).toStrictEqual(["1 file", "2 files"]);
      expect(button(CLEAR_RECORDS_LABEL).disabled).toBe(false);
    });

    it("asks before clearing the sync records, and Cancel keeps them", async () => {
      await act(() => recordUploaded(recordOf("a.txt")));
      await act(() => recordUploaded(recordOf("b.txt")));
      await render();
      await click(button(CLEAR_RECORDS_LABEL));

      const question = confirmGroup()?.querySelector("p")?.textContent;

      await click(button("Cancel"));

      expect(question).toBe(
        "Clear the sync records of 2 files? The files stay on the Autonomi network, and their addresses in Autonomi uploads.md, but the OS will show them as not uploaded."
      );
      expect(question).toBe(clearRecordsQuestion(2));
      expect(confirmGroup()).toBeNull();
      expect(syncSnapshot().records.size).toBe(2);
    });

    it("warns, before clearing, of the private files whose keys go with their records", () => {
      expect(clearRecordsQuestion(3, 1)).toContain(
        "One is a private file, whose key is kept only here: save its Autonomi file first, or it cannot be read again, unless your OS snapshot holds it."
      );
      expect(clearRecordsQuestion(3, 2)).toContain(
        "2 are private files, whose keys are kept only here"
      );
      expect(clearRecordsQuestion(3)).not.toContain("private");
    });

    it("brings the question into view as it opens, so that its buttons are seen", async () => {
      const scrolled: [Element, boolean | ScrollIntoViewOptions | undefined][] =
        [];

      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        value(this: Element, options?: boolean | ScrollIntoViewOptions) {
          scrolled.push([this, options]);
        },
      });

      try {
        await act(() => recordUploaded(recordOf("a.txt")));
        await render();

        const before = scrolled.length;

        await click(button(CLEAR_RECORDS_LABEL));

        expect(before).toBe(0);
        expect(scrolled).toStrictEqual([
          [confirmGroup(), { block: "nearest" }],
        ]);
      } finally {
        Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
      }
    });

    it("clears every sync record once Clear is pressed", async () => {
      await act(() => recordUploaded(recordOf("a.txt")));
      await render();
      await click(button(CLEAR_RECORDS_LABEL));
      await click(button("Clear"));

      expect(syncSnapshot().records.size).toBe(0);
      expect(confirmGroup()).toBeNull();
      expect(recordsCount()).toBe("None");
    });
  });

  describe("the Autonomi section: new uploads", () => {
    it("offers private or public, private chosen at first, saying what it decides", async () => {
      await render();

      expect([
        pane().querySelector(".new-uploads .label")?.textContent,
        NEW_UPLOADS_LABEL,
      ]).toStrictEqual([NEW_UPLOADS_LABEL, "New uploads go up"]);
      expect([
        pane().querySelector(".new-uploads .help")?.textContent,
        NEW_UPLOADS_HELP,
      ]).toStrictEqual([
        NEW_UPLOADS_HELP,
        "A file you upload for the first time goes up as chosen here; Add files to Autonomi and Files to update still let you choose for each upload. Only a public file can be shared by a link: what apps upload, catalogs, websites and share links always go up public.",
      ]);
      expect(newUploadWays()).toStrictEqual([
        ["Private", true],
        ["Public", false],
      ]);
    });

    it("keeps the way chosen", async () => {
      await render();
      await click(pane().querySelectorAll(".new-uploads input")[1]);

      expect([getSettings().newUploads, newUploadWays()]).toStrictEqual([
        "public",
        [
          ["Private", false],
          ["Public", true],
        ],
      ]);

      await click(pane().querySelectorAll(".new-uploads input")[0]);

      expect([getSettings().newUploads, newUploadWays()]).toStrictEqual([
        "private",
        [
          ["Private", true],
          ["Public", false],
        ],
      ]);
    });

    it("shows the way the session holds", async () => {
      act(() => loadSettings({ newUploads: "public" }));
      await render();

      expect(newUploadWays()).toStrictEqual([
        ["Private", false],
        ["Public", true],
      ]);
    });

    it("opens Share…'s public snapshot in Add files to Autonomi on Public, though new uploads go up private", async () => {
      await act(() => recordUploaded(recordOf("a.txt")));
      await render();
      await click(button(SHARE_BUTTON_LABEL));

      expect(getSettings().newUploads).toBe("private");
      expect(mockOpen).toHaveBeenCalledWith("AutonomiAddFile", {
        autonomiVisibility: "public",
        url: mockFs.writeFile.mock.lastCall?.[0],
      });
      expect(mockFs.writeFile).toHaveBeenCalledWith(
        expect.stringMatching(/\/OS snapshot\.json$/),
        expect.any(Buffer),
        true
      );
    });
  });

  describe("the Autonomi section: new versions of public files", () => {
    it("offers public or private, neither chosen at first, saying what it decides", async () => {
      await render();

      expect([
        pane().querySelector(".versions .label")?.textContent,
        VERSIONS_LABEL,
      ]).toStrictEqual([VERSIONS_LABEL, "New versions of public files go up"]);
      expect([
        pane().querySelector(".versions .help")?.textContent,
        VERSIONS_HELP,
      ]).toStrictEqual([
        VERSIONS_HELP,
        "A public file you change (one you uploaded public, or downloaded from Autonomi) goes up again as chosen here. The box in Files to update still decides per upload.",
      ]);
      expect(versions()).toStrictEqual([
        ["Public", false],
        ["Private", false],
      ]);
    });

    it("keeps the way chosen", async () => {
      await render();
      await click(pane().querySelectorAll(".versions input")[1]);

      expect([getSettings().publicFileNewVersions, versions()]).toStrictEqual([
        "private",
        [
          ["Public", false],
          ["Private", true],
        ],
      ]);

      await click(pane().querySelectorAll(".versions input")[0]);

      expect([getSettings().publicFileNewVersions, versions()]).toStrictEqual([
        "public",
        [
          ["Public", true],
          ["Private", false],
        ],
      ]);
    });

    it("shows the way the session holds", async () => {
      act(() => loadSettings({ publicFileNewVersions: "private" }));
      await render();

      expect(versions()).toStrictEqual([
        ["Public", false],
        ["Private", true],
      ]);
    });

    it("explains the OS snapshot under Save OS Snapshot, and the public one under Share", async () => {
      await render();

      expect(pane().textContent).toContain(SNAPSHOT_SAVE_HELP);
      expect(SNAPSHOT_SAVE_HELP).toBe(
        "Your OS snapshot holds every file of this OS. Files not on the Autonomi network as they are go up first (private, unless you choose otherwise), then the list is saved, encrypted for your wallet: a fresh OS loaded with your wallet gets them all back, public and private."
      );
      expect(pane().textContent).toContain(SHARE_HELP);
      expect(SHARE_HELP).toBe(
        "A public OS snapshot lists every public file of this OS as last uploaded: the files you uploaded public and the files downloaded from Autonomi. Private files and files only in this OS are left out: a private file's DataMap is a key, which goes in no public file. Share… writes the list, unencrypted, to Documents/OS snapshot.json and opens it in Add files to Autonomi; anyone with its address can load it into their OS. The files themselves are public already; the list makes them one snapshot."
      );
    });
  });

  describe("the Autonomi section: Save OS Snapshot", () => {
    it("with a file only in this OS, opens Files to update to save the snapshot there, which uploads it first", async () => {
      mockPending = { ...mockPending, files: [fileOf("notUploaded")] };
      await render();
      await click(button(BACK_UP_NOW_LABEL));

      expect(mockOpen).toHaveBeenCalledWith("FilesToUpdate", {
        snapshot: true,
      });
      expect(mockStartListBackup).not.toHaveBeenCalled();
    });

    it("with a file changed since its upload, opens Files to update the same way", async () => {
      mockPending = { ...mockPending, files: [fileOf("changed")] };
      await render();
      await click(button(BACK_UP_NOW_LABEL));

      expect(mockOpen).toHaveBeenCalledWith("FilesToUpdate", {
        snapshot: true,
      });
      expect(mockStartListBackup).not.toHaveBeenCalled();
    });

    it("with every file on the network as it is, saves the snapshot from here at once", async () => {
      await render();
      await click(button(BACK_UP_NOW_LABEL));

      expect(mockStartListBackup.mock.calls).toStrictEqual([["Settings"]]);
      expect(mockOpen).not.toHaveBeenCalled();
    });

    it("leaves a file the network does not take to its badge: the snapshot is saved from here at once", async () => {
      mockPending = { ...mockPending, files: [fileOf("notUploaded", 0)] };
      await render();
      await click(button(BACK_UP_NOW_LABEL));

      expect(mockStartListBackup).toHaveBeenCalledTimes(1);
      expect(mockOpen).not.toHaveBeenCalled();
    });

    it("says it is looking for the files not on the network while the looks under way end, its button waiting", async () => {
      let settled: (() => void) | undefined;

      mockSettling = new Promise((resolve) => {
        settled = resolve;
      });
      mockPending = { ...mockPending, files: [fileOf("notUploaded")] };
      await render();
      await click(button(BACK_UP_NOW_LABEL));

      expect([
        pane().querySelector(".status")?.textContent,
        button(BACK_UP_NOW_LABEL).disabled,
        mockOpen.mock.calls.length,
      ]).toStrictEqual([LOOKING_FOR_SNAPSHOT_TEXT, true, 0]);
      expect(LOOKING_FOR_SNAPSHOT_TEXT).toBe(
        "Looking for files not on the network…"
      );

      act(() => settled?.());
      await flush();

      expect(mockOpen).toHaveBeenCalledWith("FilesToUpdate", {
        snapshot: true,
      });
      expect([
        button(BACK_UP_NOW_LABEL).disabled,
        pane().querySelector(".status")?.textContent,
      ]).toStrictEqual([false, undefined]);
    });
  });

  describe("the Ant section: Your files", () => {
    const MB = 1024 ** 2;

    it("lets Ant read the user's files only once switched on, saying that everything stays on the device", async () => {
      await showAnt();

      const reading = switchOf(ANT_FILES_LABEL);

      expect(heading()).toBe("Ant");
      expect(reading.getAttribute("aria-checked")).toBe("false");
      expect(helpOf(reading)).toBe(ANT_FILES_HELP);

      await click(reading);

      expect(getSettings().antFiles).toBe(true);
    });

    it("reads the six folders at first, Music, Pictures and Videos by name only", async () => {
      await showAnt();

      expect(folders()).toStrictEqual([
        ["Desktop", true],
        ["Documents", true],
        ["Downloads", true],
        ["Music (names only)", true],
        ["Pictures (names only)", true],
        ["Videos (names only)", true],
      ]);
    });

    it("leaves out a folder turned off, before reading is switched on too, and puts it back in its place", async () => {
      await showAnt();
      await click(downloads());

      const without = getSettings().antFolders;

      await click(downloads());

      expect(without).toStrictEqual([
        "Desktop",
        "Documents",
        "Music",
        "Pictures",
        "Videos",
      ]);
      expect(getSettings().antFolders).toStrictEqual(
        DEFAULT_SETTINGS.antFolders
      );
      expect(getSettings().antFiles).toBe(false);
    });

    it("says it is off, and when an index is kept", async () => {
      await showAnt();

      const off = status();

      act(() => root.unmount());
      root = createRoot(container);
      mockAntIndex.snapshot = { ...OFF_INDEX, storedBytes: 9_646_899 };
      await showAnt();

      expect(off).toBe("Off: Ant does not read your files.");
      expect(status()).toBe(
        "Off: Ant does not read your files. Its index of them (9.2 MB) is kept on this device until you clear it."
      );
    });

    it("says how far a look through the folders is, with Cancel", async () => {
      act(() => loadSettings({ antFiles: true }));
      mockAntIndex.snapshot = {
        ...OFF_INDEX,
        bytes: 4 * MB,
        files: 212,
        passages: 5120,
        scan: { done: 212, total: 418 },
        status: "scanning",
      };
      await showAnt();

      expect(status()).toBe(
        "5,120 passages from 212 files · 4 MB · indexing… 212 of 418 files"
      );

      await click(button("Cancel"));

      expect(mockCancelScan).toHaveBeenCalledTimes(1);
    });

    it("says what the index holds and that it is up to date, with Rebuild", async () => {
      act(() => loadSettings({ antFiles: true }));
      mockAntIndex.snapshot = {
        ...OFF_INDEX,
        bytes: 9_646_899,
        files: 418,
        passages: 12_340,
        status: "ready",
        storedBytes: 9_646_899,
      };
      await showAnt();

      expect(status()).toBe(
        "12,340 passages from 418 files · 9.2 MB · up to date"
      );

      await click(button(REBUILD_INDEX_LABEL));

      expect(mockRebuildIndex).toHaveBeenCalledTimes(1);
    });

    it("says why the index could not be opened, and Rebuild tries again", async () => {
      act(() => loadSettings({ antFiles: true }));
      mockAntIndex.snapshot = {
        ...OFF_INDEX,
        failure: "No WebAssembly here",
        status: "failed",
      };
      await showAnt();

      expect(status()).toBe(
        "The index could not be opened: No WebAssembly here. Rebuild tries again."
      );
      expect(button(REBUILD_INDEX_LABEL).disabled).toBe(false);
    });

    it("asks before clearing the index; Cancel keeps it, Clear clears it", async () => {
      mockAntIndex.snapshot = { ...OFF_INDEX, storedBytes: 1000 };
      await showAnt();
      await click(button(CLEAR_INDEX_LABEL));

      const asked = confirmGroup()?.querySelector("p")?.textContent;

      await click(button("Cancel"));

      const kept = mockClearIndex.mock.calls.length;

      await click(button(CLEAR_INDEX_LABEL));
      await click(button("Clear"));

      expect(asked).toBe(CLEAR_INDEX_QUESTION);
      expect(kept).toBe(0);
      expect(mockClearIndex).toHaveBeenCalledTimes(1);
      expect(confirmGroup()).toBeNull();
    });

    it("has nothing to clear without an index", async () => {
      await showAnt();

      expect(button(CLEAR_INDEX_LABEL).disabled).toBe(true);
      expect(button(REBUILD_INDEX_LABEL).disabled).toBe(true);
    });
  });

  describe("the Ant section: on, where, and the About chip", () => {
    it("is on at first, its switch at its top saying what stays when it is off", async () => {
      await showAnt();

      const on = switchOf(ANT_ON_LABEL);

      expect(pane().querySelector("h2 + .help")?.textContent).toBe(
        ANT_INTRO_TEXT
      );
      expect(on.getAttribute("aria-checked")).toBe("true");
      expect(helpOf(on)).toBe(ANT_ON_HELP);

      await click(on);

      expect(getSettings().antOn).toBe(false);
    });

    it("puts Ant at the desktop's bottom right at first, or at the bottom left, or as a taskbar button only", async () => {
      await showAnt();

      const places = (): [string, boolean][] =>
        [...pane().querySelectorAll<HTMLLabelElement>(".places label")].map(
          (row) => [
            row.textContent ?? "",
            Boolean(row.querySelector("input")?.checked),
          ]
        );
      const first = places();

      await click(pane().querySelectorAll(".places input")[1]);

      const left = getSettings().antPlace;

      await click(pane().querySelectorAll(".places input")[2]);

      expect(first).toStrictEqual([
        ["Bottom right of the desktop", true],
        ["Bottom left", false],
        ["Taskbar button only", false],
      ]);
      expect(left).toBe("left");
      expect(getSettings().antPlace).toBe("taskbar");
    });

    it("shows the About chip at first, saying what a question asked with it is about, and turns it off", async () => {
      await showAnt();

      const chip = switchOf(ANT_CHIP_LABEL);

      expect(chip.getAttribute("aria-checked")).toBe("true");
      expect(helpOf(chip)).toBe(ANT_CHIP_HELP);

      await click(chip);

      expect(getSettings().antChip).toBe(false);
    });
  });

  describe("the Ant section: Model", () => {
    it("lists the installed models with their size, the one in use marked, and the others the OS lists", async () => {
      mockModelStore.current = storeWith([IN_USE, OTHER_INSTALLED, LISTED]);
      await showAnt();

      expect(modelLines()).toStrictEqual([
        "Qwen2.5 3B Instruct · Apache-2.0 · 2 GB · in use",
        "Qwen2.5 1.5B Instruct · Apache-2.0 · 1 GB",
        "Llama 3.2 3B · Apache-2.0 · 2 GB",
      ]);
      expect(
        [...pane().querySelectorAll(".ant-model .words > .help")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual([
        "Downloaded from Autonomi on 2 Nov 2026 · kept by this browser · needs 2.5 GB graphics memory",
        "Downloaded from Autonomi on 3 Nov 2026 · kept by this browser · needs 2.5 GB graphics memory",
        "needs 2.5 GB graphics memory",
      ]);
    });

    it("does the App Store's own actions: Use this model, Remove (asked first), and Install from the App Store, which opens it at Models", async () => {
      mockModelStore.current = storeWith([IN_USE, OTHER_INSTALLED, LISTED]);
      await showAnt();
      await click(rowButton(1, "Use this model"));
      await click(rowButton(0, REMOVE_MODEL_LABEL));
      await click(rowButton(2, INSTALL_FROM_STORE_LABEL));

      expect(mockModelStore.current.use).toHaveBeenCalledWith(OTHER_INSTALLED);
      expect(mockModelStore.current.ask).toHaveBeenCalledWith({
        action: "remove",
        id: IN_USE.pack.manifest.id,
      });
      expect(mockOpen).toHaveBeenCalledWith("AppStore", {
        appStore: { section: "models" },
      });
      expect(rowButton(0, "Use this model")).toBeUndefined();
    });

    it("asks before removing a model in the App Store's words; Remove removes, Keep it keeps it", async () => {
      mockModelStore.current = storeWith([IN_USE], {
        question: { action: "remove", id: IN_USE.pack.manifest.id },
      });
      await showAnt();

      const asked = confirmGroup()?.querySelector("p")?.textContent;

      await click(button(KEEP_MODEL_LABEL));
      await click(
        [...(confirmGroup()?.querySelectorAll("button") ?? [])].find(
          ({ textContent }) => textContent === REMOVE_MODEL_LABEL
        ) as HTMLButtonElement
      );

      expect(asked).toBe(confirmText("remove", "Qwen2.5 3B Instruct", 2 * GB));
      expect(mockModelStore.current.cancelQuestion).toHaveBeenCalledTimes(1);
      expect(mockModelStore.current.confirm).toHaveBeenCalledTimes(1);
    });

    it("says how far a model's install is, and that models will be listed while the OS lists none", async () => {
      const progress = {
        bytesDone: 740 * 1024 ** 2,
        connecting: false,
        file: "weights.bin",
        fileCount: 38,
        fileIndex: 14,
        rate: 0,
        totalBytes: 2 * GB,
      };

      mockModelStore.current = storeWith([LISTED], {
        installState: {
          active: {
            cancelling: false,
            id: LISTED.pack.manifest.id,
            name: "Llama 3.2 3B",
            pausing: false,
            progress,
          },
        },
      });
      await showAnt();

      const installing = pane().querySelector(
        ".ant-model .words > .help"
      )?.textContent;

      act(() => root.unmount());
      root = createRoot(container);
      mockModelStore.current = storeWith([]);
      await showAnt();

      expect(installing).toBe(installProgressText(progress));
      expect(pane().textContent).toContain(NO_MODELS_TEXT);
    });

    it("lets the browser's own AI answer where no model is installed only once switched on", async () => {
      mockWindowAI.current = "available";
      await showAnt();

      const builtIn = switchOf(ANT_BUILT_IN_LABEL);

      expect(builtIn.getAttribute("aria-checked")).toBe("false");
      expect(helpOf(builtIn)).toBe(ANT_BUILT_IN_HELP);

      await click(builtIn);

      expect(getSettings().antBuiltIn).toBe(true);
    });

    it("cannot switch the browser's own AI on or off where the browser has none, saying so, and keeps what it holds", async () => {
      act(() => loadSettings({ antBuiltIn: true }));
      await showAnt();

      const builtIn = switchOf(ANT_BUILT_IN_LABEL);

      await click(builtIn);

      expect(builtIn.disabled).toBe(true);
      expect(builtIn.getAttribute("aria-checked")).toBe("true");
      expect(helpOf(builtIn)).toBe(`${ANT_BUILT_IN_HELP} ${NO_BUILT_IN_TEXT}`);
      expect(getSettings().antBuiltIn).toBe(true);
    });
  });

  describe("the Ant section: Privacy", () => {
    it("says what leaves the device and where things are kept, and remembers chats only once switched on", async () => {
      await showAnt();

      const remember = switchOf(REMEMBER_CHATS_LABEL);

      expect(pane().querySelector(".privacy")?.textContent).toBe(PRIVACY_TEXT);
      expect(remember.getAttribute("aria-checked")).toBe("false");
      expect(helpOf(remember)).toBe(REMEMBER_CHATS_HELP);

      await click(remember);

      expect(getSettings().antRememberChats).toBe(true);
    });

    it("says whether a chat is kept, and Clear chats forgets it", async () => {
      act(() => loadSettings({ antRememberChats: true }));
      await showAnt();

      const none = valuesOf("chats");
      const clearWithNone = button(CLEAR_CHATS_LABEL).disabled;

      act(() =>
        keepChat([{ text: "When does the tram leave?", type: "user" }])
      );

      const kept = valuesOf("chats");

      await click(button(CLEAR_CHATS_LABEL));

      expect([none, kept]).toStrictEqual([
        [NO_CHAT_KEPT_TEXT],
        [CHAT_KEPT_TEXT],
      ]);
      expect(clearWithNone).toBe(true);
      expect(isChatKept()).toBe(false);
      expect(valuesOf("chats")).toStrictEqual([NO_CHAT_KEPT_TEXT]);
    });

    it("forgets the chat kept when Remember chats is turned off", async () => {
      act(() => loadSettings({ antRememberChats: true }));
      keepChat([{ text: "When does the tram leave?", type: "user" }]);
      await showAnt();
      await click(switchOf(REMEMBER_CHATS_LABEL));

      expect(getSettings().antRememberChats).toBe(false);
      expect(sessionStorage.getItem(CHATS_STORAGE_KEY)).toBeNull();
    });
  });

  describe("the Ant section: Knowledge", () => {
    it("answers from Autonomi's documentation and the OS's help at first, a switch each, the documentation named with its snapshot's date", async () => {
      await showAnt();

      const docs = switchOf(antDocsLabel("2026-11-04"));
      const help = switchOf(ANT_HELP_LABEL);

      expect(pane().textContent).toContain(KNOWLEDGE_HEADING);
      expect(docs.getAttribute("aria-checked")).toBe("true");
      expect(helpOf(docs)).toBe(ANT_DOCS_HELP);
      expect(help.getAttribute("aria-checked")).toBe("true");
      expect(helpOf(help)).toBe(ANT_HELP_HELP);
    });

    it("turns either off, kept in the settings", async () => {
      await showAnt();
      await click(switchOf(antDocsLabel("2026-11-04")));

      const docsOff = getSettings();

      await click(switchOf(ANT_HELP_LABEL));

      expect(docsOff).toMatchObject({ antDocs: false, antHelp: true });
      expect(getSettings()).toMatchObject({ antDocs: false, antHelp: false });
    });

    it("says where the snapshot came from and when, that updating it is a developer step, and that Storage does not count it", async () => {
      await showAnt();

      const knowledge = pane().querySelector(".knowledge")?.textContent;

      expect(pane().querySelector(".knowledge .snapshot")?.textContent).toBe(
        "docs.autonomi.com and WithAutonomi/skills (Apache-2.0 / MIT), developers.autonomi.com (licence not stated; included by decision) — snapshot of 2026-11-04"
      );
      expect(knowledge).toContain(SNAPSHOT_STEP_TEXT);
      expect(knowledge).toContain(KNOWLEDGE_STORAGE_TEXT);
      expect(SNAPSHOT_STEP_TEXT).toBe(
        "Updating the snapshot is a developer step (yarn ant:docs); it is shipped with the OS."
      );
    });

    it("names the licence once after the sources when every source has the same", async () => {
      mockSnapshot.mockResolvedValueOnce({
        ...SNAPSHOT,
        licences: {
          ...SNAPSHOT.licences,
          "developers.autonomi.com": "Apache-2.0 OR MIT",
        },
      });
      await showAnt();

      expect(pane().querySelector(".knowledge .snapshot")?.textContent).toBe(
        "docs.autonomi.com, developers.autonomi.com and WithAutonomi/skills (Apache-2.0 / MIT) — snapshot of 2026-11-04"
      );
    });

    it("says only that the licence is not stated of a source the project has made no decision on", async () => {
      mockSnapshot.mockResolvedValueOnce({ ...SNAPSHOT, includedBy: {} });
      await showAnt();

      expect(pane().querySelector(".knowledge .snapshot")?.textContent).toBe(
        "docs.autonomi.com and WithAutonomi/skills (Apache-2.0 / MIT), developers.autonomi.com (licence not stated) — snapshot of 2026-11-04"
      );
    });

    it("names the documentation without a date where the OS has no snapshot", async () => {
      mockSnapshot.mockResolvedValueOnce(undefined);
      await showAnt();

      expect(switchOf(ANT_DOCS_LABEL).getAttribute("aria-checked")).toBe(
        "true"
      );
      expect(pane().querySelector(".knowledge .snapshot")).toBeNull();
    });
  });

  describe("a section asked for from elsewhere (Settings › Network)", () => {
    it("is the one the window opens at, once, and the one it goes to while open", async () => {
      askForSettingsSection("Network");
      await render();

      const opened = heading();

      act(() => root.unmount());
      root = createRoot(container);
      await render();

      const reopened = heading();

      act(() => askForSettingsSection("About"));

      expect([opened, reopened, heading()]).toStrictEqual([
        "Network",
        "Autonomi",
        "About",
      ]);
      expect(
        tabs().find((tab) => tab.getAttribute("aria-selected") === "true")
          ?.textContent
      ).toBe("About");
    });
  });

  describe("the Network section: Connections", () => {
    afterEach(() => {
      document.head.querySelector("meta[data-connections]")?.remove();
    });

    it("offers three levels, with what each lets through, all at first", async () => {
      await render();
      await click(tabs()[2]);

      expect(heading()).toBe("Network");
      expect(
        pane().querySelector(".connections[role=radiogroup]")?.textContent
      ).toContain(CONNECTIONS_LABEL);
      expect(levels()).toStrictEqual([
        ["All connections", true],
        [
          "Autonomi network only — the OS and its apps reach only the Autonomi network and your wallet; websites and other internet addresses are refused.",
          false,
        ],
        [
          "None — nothing leaves this browser tab: no Autonomi network, no websites; what the OS already holds still works.",
          false,
        ],
      ]);
      expect(pane().querySelector("[role=switch]")).toBeNull();
    });

    it("says plainly that nothing comes in that the OS did not open, and what it cannot govern", async () => {
      await render();
      await click(tabs()[2]);

      expect(NO_INCOMING_TEXT).toBe(
        "A web page has no incoming connections: everything the OS receives arrives over connections it opened itself, so these two levels cover what can arrive."
      );
      expect(SCOPE_TEXT).toBe(
        "This governs what the OS and its apps open. It cannot restrict your browser, its extensions or other tabs."
      );
      expect(
        [...pane().querySelectorAll("p.help")].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual([NO_INCOMING_TEXT, SCOPE_TEXT]);
    });

    it("sets the level chosen, at once, and changes none before the session has been read", async () => {
      act(() => resetSettings());
      await render();
      await click(tabs()[2]);

      const disabled = [
        ...pane().querySelectorAll<HTMLInputElement>(".connections input"),
      ].every((radio) => radio.disabled);

      act(() => loadSettings({}));
      await choose(2);

      expect(disabled).toBe(true);
      expect(getSettings().connections).toBe("none");
      expect(levels().map(([, chosen]) => chosen)).toStrictEqual([
        false,
        false,
        true,
      ]);
    });

    it("says while the page's own policy waits for the next load that it is fully applied then, with Reload, and that open app windows keep theirs", async () => {
      await render();
      await click(tabs()[2]);

      const before = pending();

      await choose(1);

      const text = pending()?.textContent;

      await click(button(RELOAD_LABEL));
      await choose(0);

      expect(before).toBeNull();
      expect(text).toBe(`${PENDING_TEXT} ${RELOAD_LABEL}${OPEN_APPS_TEXT}`);
      expect(mockReloadOs).toHaveBeenCalledTimes(1);
      expect(pending()).toBeNull();
    });

    it("says nothing waits when the page was loaded under a restricted level and the level is again one", async () => {
      const meta = document.createElement("meta");

      meta.dataset.connections = "none";
      document.head.append(meta);
      act(() => loadSettings({ connections: "autonomi" }));
      await render();
      await click(tabs()[2]);

      const restricted = pending();

      await choose(0);

      expect(restricted).toBeNull();
      expect(pending()?.textContent).toContain(PENDING_TEXT);
    });
  });

  describe("the Storage section", () => {
    const MB = 1024 ** 2;

    it("counts the apps and the language models side by side, and what the browser says", async () => {
      mockOverview.mockResolvedValue({
        apps: { bytes: 4.1 * MB, count: 12 },
        browser: { quota: 120 * GB, usage: 1.6 * GB },
        models: {
          bytes: 1.8 * GB,
          list: [
            { bytes: 1.5 * GB, installed: true, name: "Qwen2.5 3B Instruct" },
            {
              bytes: 300 * MB,
              installed: false,
              name: "Qwen2.5 1.5B Instruct",
            },
          ],
        },
      });
      await render();
      await click(tabs()[3]);

      expect(heading()).toBe("Storage");
      expect(valuesOf("apps")).toStrictEqual(["12 installed · 4.1 MB"]);
      expect([...valuesOf("models"), ...valuesOf("model")]).toStrictEqual([
        "1 installed · 1.8 GB",
        "Qwen2.5 3B Instruct · 1.5 GB",
        "Qwen2.5 1.5B Instruct · 300 MB (paused)",
      ]);
      expect(valuesOf("browser")).toStrictEqual([
        "The OS keeps 1.6 GB here, of the 120 GB this browser allows it.",
      ]);
      expect(pane().textContent).toContain(MODELS_HELP);
    });

    it("says whether the browser keeps the OS's files for sure, and asks it to keep them on a click", async () => {
      const persist = jest.fn(() => Promise.resolve(true));

      Object.defineProperty(navigator, "storage", {
        configurable: true,
        value: { persist, persisted: () => Promise.resolve(false) },
      });
      mockOverview.mockResolvedValue({ models: { bytes: 0, list: [] } });
      await render();
      await click(tabs()[3]);

      expect(valuesOf("persistence")).toStrictEqual([
        PERSISTENCE_TEXT["best-effort"],
      ]);

      await click(button(PERSISTENCE_BUTTON_LABEL));

      expect(persist).toHaveBeenCalledTimes(1);
      expect(valuesOf("persistence")).toStrictEqual([
        PERSISTENCE_TEXT.persistent,
      ]);
    });

    it("opens the App Store at Models", async () => {
      mockOverview.mockResolvedValue({
        models: { bytes: 0, list: [] },
      });
      await render();
      await click(tabs()[3]);

      expect(valuesOf("models")).toStrictEqual(["None installed"]);

      await click(button(MODELS_BUTTON_LABEL));

      expect(mockOpen).toHaveBeenCalledWith("AppStore", {
        appStore: { section: "models" },
      });
    });

    it("counts Ant's index of the user's files, and goes to Your files", async () => {
      mockAntIndex.snapshot = { ...OFF_INDEX, storedBytes: 9_646_899 };
      await render();
      await click(tabs()[3]);

      expect(valuesOf("ant-index")).toStrictEqual(["9.2 MB"]);

      await click(button(YOUR_FILES_BUTTON_LABEL));

      expect(heading()).toBe("Ant");
    });

    it("says there is no index of the user's files when there is none", async () => {
      await render();
      await click(tabs()[3]);

      expect(valuesOf("ant-index")).toStrictEqual(["None"]);
    });

    it("says what could not be read, and leaves out what the browser does not say", async () => {
      mockOverview.mockResolvedValue({});
      await render();
      await click(tabs()[3]);

      expect(valuesOf("apps")).toStrictEqual(["Could not be read"]);
      expect(valuesOf("models")).toStrictEqual(["Could not be read"]);
      expect(valuesOf("browser")).toStrictEqual([]);
    });
  });

  describe("the About section", () => {
    it("shows the version and the licence, and opens the credits in Marked", async () => {
      await render();
      await click(tabs()[4]);

      const text = pane().textContent;

      await click(button("Credits"));

      expect(text).toContain(`Version ${PACKAGE_DATA.version}`);
      expect(text).toContain("By safemedia. MIT License.");
      expect(mockOpen).toHaveBeenCalledWith("Marked", { url: CREDITS_PATH });
    });

    it("names the author package.json names", () => {
      const { author } = JSON.parse(
        readFileSync(join(process.cwd(), "package.json"), "utf8")
      ) as { author: unknown };

      expect(author).toStrictEqual(PACKAGE_DATA.author);
    });
  });
});
