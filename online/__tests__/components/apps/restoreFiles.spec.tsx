import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import RestoreFiles, {
  ANT_HERE_TEXT,
  ANT_KEY_WORD,
  CATALOG_ADDED_TEXT,
  CATALOG_HERE_TEXT,
  IN_OS_TEXT,
  NO_LIST_TEXT as NO_LIST_OPEN_TEXT,
  RESTORE_SELECTED_LABEL,
  rowText,
} from "components/apps/RestoreFiles";
import {
  LOOKING_NOTICE_ID,
  OFFER_NOTICE_ID,
  OFFER_TEXT,
  OFFER_TITLE,
  RESTORE_LABEL,
  startOfferingRestore,
} from "components/apps/RestoreFiles/restoreOffer";
import {
  MISSING_TEXT,
  ownDataText,
} from "components/apps/RestoreFiles/SavedAppRow";
import { RESTORE_FILES_PID } from "components/apps/RestoreFiles/useOpenRestoreFiles";
import useRestoreOffer from "components/apps/RestoreFiles/useRestoreOffer";
import Settings, { RESTORE_BUTTON_LABEL } from "components/apps/Settings";
import { endNotice, getNotices } from "components/system/Notices/functions";
import {
  closeSnapshotDialog,
  snapshotDialogOpen,
} from "components/system/SnapshotDialog/snapshotDialogStore";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import processDirectory from "contexts/process/directory";
import type * as SessionContext from "contexts/session";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { encodeDataMap, encodeManifest } from "utils/apps/antManifest";
import type * as AppRestore from "utils/apps/appRestore";
import {
  NO_ADDRESS_TEXT,
  noteAppRestore,
  OTHER_PUBLISHER_TEXT,
  REINSTALL_ASKED_TEXT,
  reinstallRequestOf,
  resetAppRestore,
} from "utils/apps/appRestore";
import { type SavedApp, type SavedCatalog } from "utils/apps/appSnapshot";
import {
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
  type SyncRecord,
} from "utils/apps/fileSync";
import { validateManifest } from "utils/apps/manifest";
import type * as PackStore from "utils/apps/packStore";
import { type InstalledApp } from "utils/apps/packStore";
import { type KeptAntFile } from "utils/apps/privateAntFiles";
import type * as RestoreListModule from "utils/apps/restoreList";
import {
  ACTIVE_NAME_TEXT,
  MOUNTED_FOLDER_TEXT,
  NO_LIST_TEXT,
  NOT_WRITTEN_TEXT,
  NOT_YOUR_FOLDER_TEXT,
  notDownloadedText,
  type RestoredEntry,
  type RestoreFindEnd,
  type RestoreList,
  type RestoreSnapshot,
} from "utils/apps/restoreList";
import { keyFingerprint } from "utils/apps/signature";
import { PRIVATE_UPLOAD_WORD } from "utils/apps/uploads";
import { getFormattedSize } from "utils/functions";
import {
  AUTH_CHANGE_EVENT,
  connectWallet,
  CURRENT_USER_KEY,
} from "utils/wallet";


const WALLET = `0x${"ab".repeat(20)}`;
const DESKTOP = "/Users/Public/Desktop";
const DOCS = "/Users/Public/Documents";

const hex64 = (value: number): string => value.toString(16).padStart(64, "0");

const recordOf = (path: string, number: number): SyncRecord => ({
  address: hex64(number),
  blake3: hex64(number + 0x100),
  contentType: "text/plain",
  mtimeMs: 1_750_000_000_000,
  name: path.slice(path.lastIndexOf("/") + 1),
  path,
  size: 2048,
  uploadedAt: 1_755_000_000_000,
});

const privateRecordOf = (path: string, number: number): SyncRecord => ({
  blake3: hex64(number + 0x100),
  contentType: "application/pdf",
  dataMap: Buffer.from(
    encodeDataMap({ chunks: new Uint8Array(68).fill(number), kind: "embedded" })
  ).toString("base64"),
  mtimeMs: 1_750_000_000_000,
  name: path.slice(path.lastIndexOf("/") + 1),
  path,
  size: 2048,
  uploadedAt: 1_755_000_000_000,
});

const PHOTO = recordOf(`${DESKTOP}/photo.jpg`, 1);
const REPORT = recordOf(`${DOCS}/report.pdf`, 2);
const LIST: RestoreList = {
  listAddress: "d".repeat(64),
  records: [PHOTO, REPORT],
  savedAt: 1_758_000_000_000,
  wallet: WALLET,
};

const keyOf = (path: string, number: number): KeptAntFile => ({
  bytes: encodeManifest({
    entries: [
      {
        path: "secret.pdf",
        size: 2048,
        source: { chunks: new Uint8Array(68).fill(number), kind: "embedded" },
      },
    ],
  }),
  path,
});

const KEY = keyOf(`${DESKTOP}/secret.pdf.ant`, 7);
const NOTES_KEY = keyOf(`${DOCS}/Notes/notes.txt.ant`, 8);
const WITH_KEYS: RestoreList = { ...LIST, autonomiFiles: [KEY, NOTES_KEY] };

const mockStore: { listeners: Set<() => void>; state: RestoreSnapshot } = {
  listeners: new Set(),
  state: { finding: false },
};
const mockRestored: string[] = [];
const mockRestoreCalls: {
  antFiles: readonly KeptAntFile[];
  records: string[];
}[] = [];
const mockOutcomes = new Map<string, RestoredEntry>();
const mockBetweenFiles: { until?: Promise<void> } = {};
const mockWhileDownloading: { until?: Promise<void> } = {};
const mockDownloads: [string, string | undefined][] = [];
const mockOpen = jest.fn();
const mockMinimize = jest.fn();
const mockSetForegroundId = jest.fn();
const mockProcessesRef: { current: Record<string, object> } = { current: {} };
const mockFind = jest.fn((): Promise<RestoreFindEnd> =>
  Promise.resolve({ list: LIST, status: "found" })
);
const mockInstalledApps: InstalledApp[] = [];
const mockCatalogsHere = new Set<string>();
const mockAddCatalogBack = jest.fn((_catalog: SavedCatalog, _fs: unknown) =>
  Promise.resolve({ state: "added" as const })
);
const mockOwnData = jest.fn((_app: SavedApp, _savedAt: number) =>
  Promise.resolve({ newer: false, replaces: false })
);
const mockPutBack = jest.fn(
  (_app: SavedApp, _fs: unknown, _options?: { grants?: boolean }) =>
    Promise.resolve("Its settings and data are back.")
);

jest.mock<Partial<typeof RestoreListModule>>("utils/apps/restoreList", () => ({
  ...jest.requireActual<typeof RestoreListModule>("utils/apps/restoreList"),
  downloadRecord: (record, _fs, options) => {
    mockDownloads.push([record.path, options?.antPath]);

    return Promise.resolve({ state: "restored" });
  },
  findBackedUpList: () => mockFind(),
  restoreEntries: async (
    records,
    _fs,
    { antFiles = [], onAntRow, onRow, signal } = {}
  ) => {
    const done: RestoredEntry[] = [];
    const jobs = [
      ...records.map(({ path }): [string, RestoredEntry, typeof onRow] => [
        path,
        { state: "restored" },
        onRow,
      ]),
      ...antFiles.map(({ path }): [string, RestoredEntry, typeof onRow] => [
        path,
        { antPath: path, state: "restored" },
        onAntRow ?? onRow,
      ]),
    ];

    mockRestoreCalls.push({
      antFiles,
      records: records.map(({ path }) => path),
    });
    for (const [path, restored, tell] of jobs) {
      if (signal?.aborted) break;

      tell?.(path, { state: "restoring" });
      mockRestored.push(path);
      if (tell === onRow && records.some((record) => record.path === path)) {
        tell?.(path, { loaded: 50, state: "downloading", total: 100 });
        // eslint-disable-next-line no-await-in-loop
        await mockWhileDownloading.until;
      }

      const entry = mockOutcomes.get(path) ?? restored;

      done.push(entry);
      tell?.(path, entry);
      // eslint-disable-next-line no-await-in-loop
      await mockBetweenFiles.until;
    }

    return done;
  },
  restoreSnapshot: () => mockStore.state,
  serverRestoreSnapshot: () => mockStore.state,
  subscribeRestore: (listener) => {
    mockStore.listeners.add(listener);

    return () => {
      mockStore.listeners.delete(listener);
    };
  },
}));
jest.mock<Partial<typeof AppRestore>>("utils/apps/appRestore", () => ({
  ...jest.requireActual<typeof AppRestore>("utils/apps/appRestore"),
  addCatalogBack: (catalog, fs) => mockAddCatalogBack(catalog, fs),
  isCatalogHere: (catalog) => mockCatalogsHere.has(catalog.address),
  ownDataOf: (app, savedAt) => mockOwnData(app, savedAt),
  putBackApp: (app, fs, options) => mockPutBack(app, fs, options),
}));
jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  ...jest.requireActual<typeof PackStore>("utils/apps/packStore"),
  listInstalledApps: () => Promise.resolve([...mockInstalledApps]),
}));
jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () =>
    mockProcessesRef.current as unknown as ReturnType<
      typeof ProcessContext.getProcesses
    >,
  useProcessesActions: () =>
    ({ minimize: mockMinimize, open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  ...jest.requireActual<typeof SessionContext>("contexts/session"),
  useSessionActions: () =>
    ({ setForegroundId: mockSetForegroundId }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
}));
jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    ({}) as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
  useRootFs: () =>
    ({ mntMap: {} }) as unknown as ReturnType<
      typeof FileSystemContext.useRootFs
    >,
}));
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: () => <img alt="" />,
}));

const OfferHost = (): null => {
  useRestoreOffer();

  // eslint-disable-next-line unicorn/no-null -- a component that draws nothing
  return null;
};

const publishRestore = (next: Partial<RestoreSnapshot>): void => {
  mockStore.state = { ...mockStore.state, ...next };
  mockStore.listeners.forEach((listener) => listener());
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

const render = async (element: React.ReactElement): Promise<void> => {
  act(() =>
    root.render(<ThemeProvider theme={defaultTheme}>{element}</ThemeProvider>)
  );
  await flush();
};

const button = (text: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.textContent === text ||
      element.getAttribute("aria-label") === text
  );

  if (!match) throw new Error(`No button "${text}"`);

  return match;
};

const click = async (element: HTMLElement): Promise<void> => {
  act(() => element.click());
  await flush();
};

const rowOf = (path: string): HTMLElement => {
  const row = container.querySelector<HTMLElement>(`li[data-path="${path}"]`);

  if (!row) throw new Error(`No row for ${path}`);

  return row;
};

const boxOf = (path: string): HTMLInputElement =>
  rowOf(path).querySelector("input") as HTMLInputElement;

const selectAll = (): HTMLInputElement =>
  container.querySelector(".all input") as HTMLInputElement;

const chosenText = (): null | string | undefined =>
  container.querySelector("[role=status]")?.textContent;

const statusOf = (path: string): null | string | undefined =>
  rowOf(path).querySelector(".status")?.textContent;

const appRow = (id: string): HTMLElement => {
  const found = container.querySelector<HTMLElement>(`li[data-app="${id}"]`);

  if (!found) throw new Error(`No row for the app ${id}`);

  return found;
};

const appStatus = (id: string): string[] =>
  [...appRow(id).querySelectorAll(".status")].map(
    ({ textContent }) => textContent ?? ""
  );

const readRecords = async (
  records: readonly SyncRecord[] = []
): Promise<void> => {
  const files = new Map<string, string>();

  setSyncStorage({
    exists: (path) => Promise.resolve(files.has(path)),
    mkdirRecursive: () => Promise.resolve(),
    readFile: (path) =>
      files.has(path)
        ? Promise.resolve(Buffer.from(files.get(path) ?? ""))
        : Promise.reject(new Error("ENOENT")),
    updateFolder: () => Promise.resolve(),
    writeFile: (path, data) => {
      files.set(path, data.toString());

      return Promise.resolve(true);
    },
  });
  await loadSyncRecords();
  await Promise.all(records.map((record) => recordUploaded(record)));
};

const connect = (address: string): void => {
  if (address) localStorage.setItem(CURRENT_USER_KEY, address);
  else localStorage.removeItem(CURRENT_USER_KEY);
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
};

const noticeOf = (
  id: string
): ReturnType<typeof getNotices>[number] | undefined =>
  getNotices().find((notice) => notice.id === id);

const pressRestore = async (): Promise<void> => {
  const offer = noticeOf(OFFER_NOTICE_ID);

  endNotice(OFFER_NOTICE_ID, "action");
  offer?.action?.onClick();
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
};

describe("restoring the file list", () => {
  beforeEach(() => {
    localStorage.clear();
    resetSyncRecords();
    mockStore.listeners.clear();
    mockStore.state = { finding: false };
    mockRestored.length = 0;
    mockRestoreCalls.length = 0;
    mockOutcomes.clear();
    mockBetweenFiles.until = undefined;
    mockDownloads.length = 0;
    mockWhileDownloading.until = undefined;
    mockProcessesRef.current = {};
    mockInstalledApps.length = 0;
    mockCatalogsHere.clear();
    resetAppRestore();
    [
      mockOpen,
      mockFind,
      mockMinimize,
      mockSetForegroundId,
      mockAddCatalogBack,
      mockOwnData,
      mockPutBack,
    ].forEach((mock) => mock.mockClear());
    getNotices().forEach(({ id }) => endNotice(id, "closed"));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  describe("the Restore files window", () => {
    it("is a single window of 680 by 480, titled Restore files, with its own icon", () => {
      expect(processDirectory.RestoreFiles).toMatchObject({
        defaultSize: { height: 480, width: 680 },
        icon: "/System/Icons/restore_files.webp",
        singleton: true,
        title: "Restore files",
      });
    });

    it("says how to find a list when none is open", async () => {
      await render(<RestoreFiles id="RestoreFiles" />);

      expect(container.textContent).toBe(NO_LIST_OPEN_TEXT);
    });

    it("lists the files backed up, each with its name, folder, size, date and address, all chosen", async () => {
      publishRestore({ list: LIST });
      await render(<RestoreFiles id="RestoreFiles" />);

      const row = rowOf(PHOTO.path);

      expect(row.querySelector(".name")?.textContent).toBe("photo.jpg");
      expect(row.querySelector(".folder")?.textContent).toBe(DESKTOP);
      expect(row.querySelector(".address")?.getAttribute("title")).toBe(
        PHOTO.address
      );
      expect(row.querySelector(".size")?.textContent).toBe("2.00 KB");
      expect([
        boxOf(PHOTO.path).checked,
        boxOf(REPORT.path).checked,
      ]).toStrictEqual([true, true]);
    });

    it("gives what follows its header its own height, not the window's", async () => {
      publishRestore({ list: LIST });
      await render(<RestoreFiles id="RestoreFiles" />);

      const css = [...document.querySelectorAll("style")]
        .map(({ textContent }) => textContent)
        .join("\n");

      expect(css).toMatch(/>\s*header\s*\+\s*\*\s*\{\s*height:\s*auto;?\s*\}/);
    });

    it("has a file the OS has already not chosen, and says so", async () => {
      await readRecords([PHOTO]);
      publishRestore({ list: LIST });
      await render(<RestoreFiles id="RestoreFiles" />);

      expect(boxOf(PHOTO.path).checked).toBe(false);
      expect(boxOf(PHOTO.path).disabled).toBe(true);
      expect(rowOf(PHOTO.path).querySelector(".status")?.textContent).toBe(
        IN_OS_TEXT
      );
    });

    it("shows a private file as private, its DataMap nowhere, and has it in the OS already by the same DataMap alone", async () => {
      const secret = privateRecordOf(`${DOCS}/secret.pdf`, 4);
      const notes = privateRecordOf(`${DOCS}/notes.txt`, 5);

      await readRecords([secret, privateRecordOf(notes.path, 6)]);
      publishRestore({ list: { ...LIST, records: [secret, notes] } });
      await render(<RestoreFiles id="RestoreFiles" />);

      expect(rowOf(secret.path).querySelector(".address")?.textContent).toBe(
        PRIVATE_UPLOAD_WORD
      );
      expect(container.innerHTML).not.toContain(secret.dataMap);
      expect(rowOf(secret.path).querySelector(".status")?.textContent).toBe(
        IN_OS_TEXT
      );
      expect([
        boxOf(secret.path).checked,
        boxOf(notes.path).checked,
      ]).toStrictEqual([false, true]);
    });

    it("restores the files chosen, one after another, and says how it went", async () => {
      publishRestore({ list: LIST });
      await render(<RestoreFiles id="RestoreFiles" />);
      await click(button(RESTORE_SELECTED_LABEL));

      expect(mockRestored).toStrictEqual([PHOTO.path, REPORT.path]);
      expect(rowOf(PHOTO.path).querySelector(".status")?.textContent).toBe(
        rowText({ state: "restored" })
      );
      expect(rowText({ state: "restored" })).toBe("Downloaded to its place.");
      expect(container.querySelector(".ended")?.textContent).toBe(
        "2 downloaded."
      );
      expect(button("Download photo.jpg").disabled).toBe(true);
    });

    it("shows each file's download with a progress bar as Restore selected brings it back", async () => {
      const held: { next?: () => void } = {};

      mockWhileDownloading.until = new Promise((resolve) => {
        held.next = resolve;
      });
      publishRestore({ list: LIST });
      await render(<RestoreFiles id="RestoreFiles" />);
      await click(button(RESTORE_SELECTED_LABEL));

      const bar = rowOf(PHOTO.path).querySelector("progress");

      expect([
        bar?.getAttribute("max"),
        bar?.getAttribute("value"),
        bar?.getAttribute("aria-label"),
        rowOf(PHOTO.path).querySelector(".status")?.textContent,
      ]).toStrictEqual([
        "100",
        "50",
        "Downloading photo.jpg",
        "Downloading: 50%…",
      ]);

      held.next?.();
      await flush();

      expect(rowOf(PHOTO.path).querySelector("progress")).toBeNull();
    });

    it("says why a file came back as an Autonomi file, and keeps its Download to try again", async () => {
      const kept: RestoredEntry = {
        antPath: `${PHOTO.path}.ant`,
        state: "restored",
        text: notDownloadedText("Could not reach the Autonomi network."),
      };

      mockOutcomes.set(PHOTO.path, kept);
      publishRestore({ list: LIST });
      await render(<RestoreFiles id="RestoreFiles" />);
      await click(button(RESTORE_SELECTED_LABEL));

      expect(rowOf(PHOTO.path).querySelector(".status")?.textContent).toBe(
        kept.text
      );
      expect(container.querySelector(".ended")?.textContent).toBe(
        "1 downloaded, 1 back as an Autonomi file."
      );
      expect(button("Download photo.jpg").disabled).toBe(false);
    });

    it("lists a file it may not restore with why: not chosen, no Download, not restored", async () => {
      const shortcut = recordOf("/Users/Public/Start Menu/Bank.url", 3);

      publishRestore({ list: { ...LIST, records: [PHOTO, shortcut] } });
      await render(<RestoreFiles id="RestoreFiles" />);

      expect(rowOf(shortcut.path).querySelector(".status")?.textContent).toBe(
        NOT_YOUR_FOLDER_TEXT
      );
      expect([
        boxOf(shortcut.path).checked,
        boxOf(shortcut.path).disabled,
      ]).toStrictEqual([false, true]);
      expect(button("Download Bank.url").disabled).toBe(true);

      await click(button(RESTORE_SELECTED_LABEL));

      expect(mockRestored).toStrictEqual([PHOTO.path]);
    });

    it("stops Restore selected between files once the window closes", async () => {
      const held: { next?: () => void } = {};

      mockBetweenFiles.until = new Promise((resolve) => {
        held.next = resolve;
      });
      publishRestore({ list: LIST });
      await render(<RestoreFiles id="RestoreFiles" />);
      await click(button(RESTORE_SELECTED_LABEL));
      act(() => root.render(<div />));
      held.next?.();
      await flush();

      expect(mockRestored).toStrictEqual([PHOTO.path]);
    });

    it("restores no file left out", async () => {
      publishRestore({ list: LIST });
      await render(<RestoreFiles id="RestoreFiles" />);
      act(() => boxOf(REPORT.path).click());
      await click(button(RESTORE_SELECTED_LABEL));

      expect(mockRestored).toStrictEqual([PHOTO.path]);
    });

    it("downloads a file with Download, passing it its Autonomi file once that is how it came back", async () => {
      mockOutcomes.set(PHOTO.path, {
        antPath: `${PHOTO.path}.ant`,
        state: "restored",
        text: notDownloadedText("Could not reach the Autonomi network."),
      });
      publishRestore({ list: LIST });
      await render(<RestoreFiles id="RestoreFiles" />);
      await click(button("Download report.pdf"));
      await click(button(RESTORE_SELECTED_LABEL));
      await click(button("Download photo.jpg"));

      expect(mockDownloads).toStrictEqual([
        [REPORT.path, undefined],
        [PHOTO.path, `${PHOTO.path}.ant`],
      ]);
      expect(mockRestored).toStrictEqual([PHOTO.path]);
    });

    describe("the Autonomi files the snapshot keeps", () => {
      it("are listed after the files, each with its name, folder and size, Private key where an address would show, chosen, with no Download", async () => {
        publishRestore({ list: WITH_KEYS });
        await render(<RestoreFiles id="RestoreFiles" />);

        const row = rowOf(KEY.path);

        expect(
          [...container.querySelectorAll<HTMLElement>("li.file")].map(
            ({ dataset }) => dataset.path
          )
        ).toStrictEqual([PHOTO.path, REPORT.path, KEY.path, NOTES_KEY.path]);
        expect(
          [".name", ".folder", ".address", ".size"].map(
            (part) => row.querySelector(part)?.textContent
          )
        ).toStrictEqual([
          "secret.pdf.ant",
          DESKTOP,
          ANT_KEY_WORD,
          getFormattedSize(KEY.bytes.length),
        ]);
        expect(row.querySelector("button")).toBeNull();
        expect([
          boxOf(KEY.path).checked,
          boxOf(NOTES_KEY.path).checked,
        ]).toStrictEqual([true, true]);
      });

      it("show nothing of the key they hold", async () => {
        publishRestore({ list: WITH_KEYS });
        await render(<RestoreFiles id="RestoreFiles" />);

        expect(container.innerHTML).not.toContain(
          Buffer.from(KEY.bytes).toString("base64")
        );
        expect(container.innerHTML).not.toContain(
          Buffer.from(KEY.bytes).toString("hex")
        );
      });

      it("are counted with the files, in the intro and among those chosen", async () => {
        publishRestore({ list: WITH_KEYS });
        await render(<RestoreFiles id="RestoreFiles" />);

        expect(container.querySelector(".intro")?.textContent).toMatch(
          /: 4 files\.$/
        );
        expect(chosenText()).toBe("4 files chosen");
      });

      it("are taken in by Select all, and left out one by one, as the files are", async () => {
        publishRestore({ list: WITH_KEYS });
        await render(<RestoreFiles id="RestoreFiles" />);
        act(() => boxOf(NOTES_KEY.path).click());

        const oneOut = [
          chosenText(),
          selectAll().checked,
          selectAll().indeterminate,
        ];

        act(() => selectAll().click());

        const allIn = [
          chosenText(),
          selectAll().checked,
          boxOf(NOTES_KEY.path).checked,
        ];

        act(() => selectAll().click());

        const noneIn = [
          chosenText(),
          boxOf(KEY.path).checked,
          button(RESTORE_SELECTED_LABEL).disabled,
        ];

        expect([oneOut, allIn, noneIn]).toStrictEqual([
          ["3 files chosen", false, true],
          ["4 files chosen", true, true],
          ["0 files chosen", false, true],
        ]);
      });

      it("are restored by Restore selected after the files, those left out not, each row saying how it went", async () => {
        publishRestore({ list: WITH_KEYS });
        await render(<RestoreFiles id="RestoreFiles" />);
        act(() => boxOf(NOTES_KEY.path).click());
        await click(button(RESTORE_SELECTED_LABEL));

        expect(mockRestoreCalls).toStrictEqual([
          { antFiles: [KEY], records: [PHOTO.path, REPORT.path] },
        ]);
        expect(statusOf(KEY.path)).toBe(
          rowText({ antPath: KEY.path, state: "restored" })
        );
        expect(statusOf(NOTES_KEY.path)).toBeUndefined();
        expect(boxOf(NOTES_KEY.path).disabled).toBe(false);
        expect(container.querySelector(".ended")?.textContent).toBe(
          "2 downloaded, 1 back as an Autonomi file."
        );
      });

      it("say the same Autonomi file is here when it is, where a file's row says it shows as uploaded", async () => {
        mockOutcomes.set(PHOTO.path, { state: "here" });
        mockOutcomes.set(KEY.path, { state: "here" });
        publishRestore({ list: WITH_KEYS });
        await render(<RestoreFiles id="RestoreFiles" />);
        await click(button(RESTORE_SELECTED_LABEL));

        expect(statusOf(KEY.path)).toBe(ANT_HERE_TEXT);
        expect(ANT_HERE_TEXT).toBe("The same Autonomi file is here.");
        expect(statusOf(PHOTO.path)).toBe(
          "The same file is here: it shows as uploaded."
        );
        expect(container.querySelector(".ended")?.textContent).toBe(
          "1 downloaded, 1 back as an Autonomi file, 2 here already."
        );
      });

      it("say when one was saved beside another file, or not written, and cannot be chosen again", async () => {
        const beside: RestoredEntry = {
          antPath: `${DESKTOP}/secret (1).pdf.ant`,
          state: "beside",
        };

        mockOutcomes.set(KEY.path, beside);
        mockOutcomes.set(NOTES_KEY.path, {
          state: "failed",
          text: NOT_WRITTEN_TEXT,
        });
        publishRestore({ list: WITH_KEYS });
        await render(<RestoreFiles id="RestoreFiles" />);
        await click(button(RESTORE_SELECTED_LABEL));

        expect(statusOf(KEY.path)).toBe(rowText(beside));
        expect(
          rowOf(NOTES_KEY.path).querySelector(".status.failed")?.textContent
        ).toBe(NOT_WRITTEN_TEXT);
        expect(container.querySelector(".ended")?.textContent).toBe(
          "2 downloaded, 1 saved beside another file, 1 failed."
        );
        expect([
          boxOf(KEY.path).disabled,
          boxOf(NOTES_KEY.path).disabled,
          chosenText(),
        ]).toStrictEqual([true, true, "0 files chosen"]);
      });

      it("are listed with why where they may not go: not chosen, not restored", async () => {
        const startMenu = keyOf("/Users/Public/Start Menu/key.ant", 9);
        const zipped = keyOf(`${DESKTOP}/photos.zip/key.ant`, 10);

        publishRestore({
          list: { ...LIST, autonomiFiles: [KEY, startMenu, zipped] },
        });
        await render(<RestoreFiles id="RestoreFiles" />);

        const why = [startMenu, zipped].map(
          ({ path }) => rowOf(path).querySelector(".status.failed")?.textContent
        );
        const boxes = [startMenu, zipped].map(({ path }) => [
          boxOf(path).checked,
          boxOf(path).disabled,
        ]);

        await click(button(RESTORE_SELECTED_LABEL));

        expect(why).toStrictEqual([NOT_YOUR_FOLDER_TEXT, MOUNTED_FOLDER_TEXT]);
        expect(boxes).toStrictEqual([
          [false, true],
          [false, true],
        ]);
        expect(mockRestoreCalls.map(({ antFiles }) => antFiles)).toStrictEqual([
          [KEY],
        ]);
      });

      it("listed at the path of a file the snapshot lists too (an Autonomi file uploaded), have a row of their own, chosen and restored apart", async () => {
        const uploadedKey = recordOf(KEY.path, 11);
        const antRow = (): HTMLElement | undefined =>
          [
            ...container.querySelectorAll<HTMLElement>(
              `li[data-path="${KEY.path}"]`
            ),
          ][1];

        publishRestore({
          list: { ...LIST, autonomiFiles: [KEY], records: [uploadedKey] },
        });
        await render(<RestoreFiles id="RestoreFiles" />);

        const before = [
          antRow()?.querySelector("input")?.checked,
          antRow()?.querySelector(".status")?.textContent,
          chosenText(),
        ];

        await click(button(RESTORE_SELECTED_LABEL));

        expect(antRow()?.querySelector(".address")?.textContent).toBe(
          ANT_KEY_WORD
        );
        expect(before).toStrictEqual([true, undefined, "1 file chosen"]);
        expect(mockRestoreCalls).toStrictEqual([
          { antFiles: [KEY], records: [] },
        ]);
        expect([
          antRow()?.querySelector(".status")?.textContent,
          statusOf(KEY.path),
        ]).toStrictEqual([
          rowText({ antPath: KEY.path, state: "restored" }),
          ACTIVE_NAME_TEXT,
        ]);
      });

      it("alone in a snapshot, are listed, chosen and restored", async () => {
        publishRestore({
          list: { ...LIST, autonomiFiles: [KEY], records: [] },
        });
        await render(<RestoreFiles id="RestoreFiles" />);

        const before = [
          container.querySelector(".intro")?.textContent?.endsWith(": 1 file."),
          container.textContent?.includes("The list backed up holds no file."),
          selectAll().checked,
          chosenText(),
        ];

        await click(button(RESTORE_SELECTED_LABEL));

        expect(before).toStrictEqual([true, false, true, "1 file chosen"]);
        expect(mockRestoreCalls).toStrictEqual([
          { antFiles: [KEY], records: [] },
        ]);
      });
    });

    describe("the apps and the app catalogs the snapshot keeps", () => {
      const PUBLISHER_KEY = Buffer.alloc(32, 2).toString("base64url");
      const STAR_CHART: SavedApp = {
        address: hex64(0xa1),
        files: [
          {
            bytes: Uint8Array.from(Buffer.from('{"stars":3}')),
            mtimeMs: 1,
            path: "catalogs/stars.json",
          },
        ],
        grants: { storage: true },
        id: "star-chart",
        leftOut: { files: 2, paths: ["a.bin", "b.bin"], settings: false },
        name: "Star Chart",
        packHash: hex64(0xa2),
        publisher: "Sky Maps",
        publisherKey: PUBLISHER_KEY,
        source: "autonomi",
        storage: { zoom: "2" },
        version: "1.2.0",
      };
      const SKY_MAPS: SavedApp = {
        ...STAR_CHART,
        address: undefined,
        id: "sky-maps",
        leftOut: undefined,
        name: "Sky Maps",
        source: "file",
      };
      const TOOLS: SavedCatalog = { address: hex64(0xc1), title: "Tools" };
      const GAMES: SavedCatalog = {
        address: hex64(0xc2),
        lasting: true,
        title: "Games",
      };
      const WITH_APPS: RestoreList = {
        ...LIST,
        apps: [STAR_CHART, SKY_MAPS],
        catalogs: [TOOLS, GAMES],
      };

      const installedHere = (publisherKey: string): InstalledApp => {
        const validation = validateManifest({
          entry: "index.html",
          id: "star-chart",
          name: "Star Chart",
          permissions: [{ key: "storage" }],
          publisher: "Sky Maps",
          sdk: 1,
          version: "1.2.0",
        });

        if (!validation.ok) throw new Error(validation.errors.join("; "));

        return {
          grants: { storage: true },
          identity: "star-chart",
          installedAt: 1,
          manifest: validation.manifest,
          packHash: hex64(0xa2),
          publisherKey,
          source: "autonomi",
          updatedAt: 1,
          version: "1.2.0",
        };
      };

      it("lists them after the files, counted in the window's line, each app with its version, publisher and key", async () => {
        publishRestore({ list: WITH_APPS });
        await render(<RestoreFiles id="RestoreFiles" />);

        expect(container.querySelector(".intro")?.textContent).toMatch(
          /: 2 files, 2 app catalogs and 2 apps\.$/
        );
        expect(appRow("star-chart").querySelector(".folder")?.textContent).toBe(
          `App · version 1.2.0 · Sky Maps · key ${keyFingerprint(PUBLISHER_KEY)}`
        );
        expect(rowOf(`catalog:${GAMES.address}`).textContent).toContain(
          "followed at its lasting address"
        );
      });

      it("has its catalogs chosen with the files, but one the App Store keeps already, and Restore selected adds them back", async () => {
        mockCatalogsHere.add(GAMES.address);
        publishRestore({ list: WITH_APPS });
        await render(<RestoreFiles id="RestoreFiles" />);

        expect([
          boxOf(`catalog:${TOOLS.address}`).checked,
          boxOf(`catalog:${GAMES.address}`).disabled,
          statusOf(`catalog:${GAMES.address}`),
          chosenText(),
        ]).toStrictEqual([
          true,
          true,
          CATALOG_HERE_TEXT,
          "2 files and 1 app catalog chosen",
        ]);

        await click(button(RESTORE_SELECTED_LABEL));

        expect(
          mockAddCatalogBack.mock.calls.map(([catalog]) => catalog)
        ).toStrictEqual([TOOLS]);
        expect(statusOf(`catalog:${TOOLS.address}`)).toBe(CATALOG_ADDED_TEXT);
        expect(container.querySelector(".ended")?.textContent).toContain(
          "1 app catalog added to the App Store"
        );
      });

      it("says of an app how it stands here, what the snapshot left out of it, and that one installed from a file has nothing to come back from", async () => {
        publishRestore({ list: WITH_APPS });
        await render(<RestoreFiles id="RestoreFiles" />);

        expect(appStatus("star-chart")).toStrictEqual([
          MISSING_TEXT,
          "Too large for the snapshot, so not kept: 2 of its files.",
        ]);
        expect(appStatus("sky-maps")).toStrictEqual([NO_ADDRESS_TEXT]);
        expect(appRow("sky-maps").querySelector("button")).toBeNull();
      });

      it("has the App Store install one again with Reinstall, and says how it goes", async () => {
        publishRestore({ list: WITH_APPS });
        await render(<RestoreFiles id="RestoreFiles" />);
        await click(button("Reinstall Star Chart"));

        expect(reinstallRequestOf("star-chart")).toBe(STAR_CHART);
        expect(mockOpen).toHaveBeenCalledWith("AppStore", {
          appStore: { reinstall: "star-chart" },
        });
        expect(appStatus("star-chart")[0]).toBe(REINSTALL_ASKED_TEXT);

        act(() =>
          noteAppRestore("star-chart", {
            state: "back",
            text: "Reinstalled. Its settings and data are back.",
          })
        );

        expect(appStatus("star-chart")[0]).toBe(
          "Reinstalled. Its settings and data are back."
        );
        expect(appRow("star-chart").querySelector("button")).toBeNull();
      });

      it("leaves the settings and data of an app installed here from another publisher as they are", async () => {
        mockInstalledApps.push(
          installedHere(Buffer.alloc(32, 9).toString("base64url"))
        );
        publishRestore({ list: WITH_APPS });
        await render(<RestoreFiles id="RestoreFiles" />);

        expect(appStatus("star-chart")[0]).toBe(OTHER_PUBLISHER_TEXT);
        expect(appRow("star-chart").querySelector("button")).toBeNull();
      });

      it("puts the snapshot's settings and data back in an app installed here from the same publisher, asking first when they would replace its own", async () => {
        mockInstalledApps.push(installedHere(PUBLISHER_KEY));
        mockOwnData.mockResolvedValueOnce({ newer: true, replaces: true });
        publishRestore({ list: WITH_APPS });
        await render(<RestoreFiles id="RestoreFiles" />);
        await click(button("Put back Star Chart's settings and data"));

        expect(
          appRow("star-chart").querySelector(".question")?.textContent
        ).toContain(ownDataText("Star Chart", true));
        expect(mockPutBack).not.toHaveBeenCalled();

        const question = appRow("star-chart").querySelector(
          ".question"
        ) as HTMLElement;

        await click(
          [...question.querySelectorAll("button")].find(
            ({ textContent }) => textContent === "Put back"
          ) as HTMLButtonElement
        );

        expect(mockPutBack.mock.calls[0]?.[0]).toBe(STAR_CHART);
        expect(mockPutBack.mock.calls[0]?.[2]).toStrictEqual({ grants: true });
        expect(appStatus("star-chart")[0]).toBe(
          "Its settings and data are back."
        );
      });

      it("puts them back without asking when the app has nothing of its own they would replace, and asks nothing on Cancel", async () => {
        mockInstalledApps.push(installedHere(PUBLISHER_KEY));
        mockOwnData.mockResolvedValueOnce({ newer: false, replaces: true });
        publishRestore({ list: WITH_APPS });
        await render(<RestoreFiles id="RestoreFiles" />);
        await click(button("Put back Star Chart's settings and data"));

        const question = appRow("star-chart").querySelector(
          ".question"
        ) as HTMLElement;

        await click(
          [...question.querySelectorAll("button")].find(
            ({ textContent }) => textContent === "Cancel"
          ) as HTMLButtonElement
        );

        expect(mockPutBack).not.toHaveBeenCalled();
        expect(appRow("star-chart").querySelector(".question")).toBeNull();

        await click(button("Put back Star Chart's settings and data"));

        expect(mockPutBack).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("the offer when a wallet connects", () => {
    it("is made once the records are read, when there are none, once per wallet", async () => {
      const stop = startOfferingRestore(mockOpen);

      connect(WALLET);

      expect(noticeOf(OFFER_NOTICE_ID)).toBeUndefined();

      await readRecords();

      const offer = noticeOf(OFFER_NOTICE_ID);

      expect([offer?.title, offer?.text, offer?.persistent]).toStrictEqual([
        OFFER_TITLE,
        OFFER_TEXT,
        true,
      ]);

      endNotice(OFFER_NOTICE_ID, "closed");
      connect("");
      connect(WALLET);
      await flush();
      stop();

      expect(noticeOf(OFFER_NOTICE_ID)).toBeUndefined();
    });

    it("is not made to an OS with uploaded files", async () => {
      await readRecords([PHOTO]);

      const stop = startOfferingRestore(mockOpen);

      connect(WALLET);
      await flush();
      stop();

      expect(noticeOf(OFFER_NOTICE_ID)).toBeUndefined();
    });
  });

  describe("a Restore files window running already", () => {
    it("is brought back from the taskbar and to the front by Settings' Restore from wallet", async () => {
      mockProcessesRef.current = { [RESTORE_FILES_PID]: { minimized: true } };
      await render(<Settings id="Settings" />);
      await click(button(RESTORE_BUTTON_LABEL));
      await flush();

      expect(mockMinimize).toHaveBeenCalledWith(RESTORE_FILES_PID);
      expect(mockSetForegroundId).toHaveBeenCalledWith(RESTORE_FILES_PID);
      expect(mockOpen).not.toHaveBeenCalled();
    });

    it("is not offered by a notice once the desktop offers it: the OS snapshot dialog opens in its place", async () => {
      await readRecords();
      await render(<OfferHost />);
      connect(WALLET);
      await flush();

      expect(snapshotDialogOpen()).toBe(true);
      expect(noticeOf(OFFER_NOTICE_ID)).toBeUndefined();
      act(() => closeSnapshotDialog());
    });

    it("is the notice, not the dialog, for a wallet connected on the way to a payment: the window being paid in stays in front", async () => {
      await readRecords();
      await render(<OfferHost />);
      window.ethereum = {
        request: ({ method }) =>
          Promise.resolve(method === "eth_requestAccounts" ? [WALLET] : []),
      };
      await act(async () => {
        await connectWallet("payment");
      });
      await flush();

      expect([
        snapshotDialogOpen(),
        noticeOf(OFFER_NOTICE_ID)?.title,
      ]).toStrictEqual([false, OFFER_TITLE]);
      endNotice(OFFER_NOTICE_ID, "closed");
      delete window.ethereum;
    });
  });

  describe("the Settings window's Restore from wallet", () => {
    it("looks for the list and opens Restore files when it is found", async () => {
      await render(<Settings id="Settings" />);
      await click(button(RESTORE_BUTTON_LABEL));

      expect(mockFind).toHaveBeenCalledTimes(1);
      expect(mockOpen).toHaveBeenCalledWith("RestoreFiles");
    });

    it("opens nothing when there is no list, and says so", async () => {
      mockFind.mockResolvedValueOnce({ status: "none", text: NO_LIST_TEXT });
      await render(<Settings id="Settings" />);
      await click(button(RESTORE_BUTTON_LABEL));
      act(() => publishRestore({ text: NO_LIST_TEXT }));

      expect(mockOpen).not.toHaveBeenCalled();
      expect(container.textContent).toContain(NO_LIST_TEXT);
    });

    it("waits while the list is looked for", async () => {
      publishRestore({ finding: true });
      await render(<Settings id="Settings" />);

      expect(button(RESTORE_BUTTON_LABEL).disabled).toBe(true);
    });
  });
});

describe("the offer's Restore", () => {
  beforeEach(async () => {
    localStorage.clear();
    resetSyncRecords();
    mockOpen.mockClear();
    mockFind.mockClear();
    getNotices().forEach(({ id }) => endNotice(id, "closed"));
    await readRecords();
  });

  it("opens the window with the list found", async () => {
    const stop = startOfferingRestore(mockOpen);

    connect(WALLET);
    await pressRestore();
    stop();

    expect(mockFind).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledTimes(1);
    expect(noticeOf(LOOKING_NOTICE_ID)).toBeUndefined();
  });

  it("says there is none, opening nothing", async () => {
    mockFind.mockResolvedValueOnce({ status: "none", text: NO_LIST_TEXT });

    const stop = startOfferingRestore(mockOpen);

    connect(WALLET);
    await pressRestore();
    stop();

    expect(mockOpen).not.toHaveBeenCalled();
    expect(noticeOf(LOOKING_NOTICE_ID)?.title).toBe(NO_LIST_TEXT);
  });

  it("is offered as a button of the offer", () => {
    const stop = startOfferingRestore(mockOpen);

    connect(WALLET);
    stop();

    expect(noticeOf(OFFER_NOTICE_ID)?.action?.label).toBe(RESTORE_LABEL);
  });
});
