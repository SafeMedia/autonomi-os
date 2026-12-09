import { basename } from "path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  ASK_NO,
  ASK_TEXT,
  ASK_TITLE,
  ASK_YES,
  changedTitle,
  KEEP_PUBLIC_LABEL,
  LATER_LABEL,
  MAKE_PRIVATE_LABEL,
  manyChangedTitle,
  PUBLIC_FILE_TITLE,
  publicFileText,
  startAskingToUpload,
  UPLOAD_LABEL,
} from "components/apps/FilesToUpdate/askToUpload";
import useAskToUpload from "components/apps/FilesToUpdate/useAskToUpload";
import type * as UseOpenFilesToUpdateModule from "components/apps/FilesToUpdate/useOpenFilesToUpdate";
import Notices from "components/system/Notices";
import {
  endNotice,
  getNotices,
  NOTICE_TIMEOUT_MS,
} from "components/system/Notices/functions";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import {
  loadSyncRecords,
  recordUploaded,
  resetSyncRecords,
  setSyncStorage,
} from "utils/apps/fileSync";
import type * as PendingSync from "utils/apps/pendingSync";
import { type PendingFile } from "utils/apps/pendingSync";
import { resetUploads, startTrackedUpload } from "utils/apps/uploads";
import {
  DEFAULT_SETTINGS,
  getSettings,
  loadSettings,
  resetSettings,
  setSetting,
} from "utils/settings";


const DESKTOP = "/Users/Public/Desktop";
const NOTES = `${DESKTOP}/notes.txt`;

const mockListed = new Map<string, PendingFile>();
const mockChangeListeners = new Set<(files: readonly PendingFile[]) => void>();
const mockListListeners = new Set<() => void>();
const mockOpenFilesToUpdate = jest.fn();

jest.mock<Partial<typeof PendingSync>>("utils/apps/pendingSync", () => ({
  pendingFileOf: (path: string) => mockListed.get(path),
  subscribePending: (listener: () => void) => {
    mockListListeners.add(listener);

    return () => {
      mockListListeners.delete(listener);
    };
  },
  subscribePendingChanges: (
    listener: (files: readonly PendingFile[]) => void
  ) => {
    mockChangeListeners.add(listener);

    return () => {
      mockChangeListeners.delete(listener);
    };
  },
}));
jest.mock<Partial<typeof UseOpenFilesToUpdateModule>>(
  "components/apps/FilesToUpdate/useOpenFilesToUpdate",
  () => ({ __esModule: true, default: () => mockOpenFilesToUpdate })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

const fileAt = (path: string, size = 100): PendingFile => ({
  mtimeMs: 1_760_000_000_000,
  path,
  size,
  state: "changed",
});

const written = (...files: PendingFile[]): void => {
  files.forEach((file) => mockListed.set(file.path, file));
  act(() => mockChangeListeners.forEach((listener) => listener(files)));
};

const unlisted = (path: string): void => {
  mockListed.delete(path);
  act(() => mockListListeners.forEach((listener) => listener()));
};

const recordOf = async (
  path: string,
  visibility: "private" | "public"
): Promise<void> => {
  await recordUploaded({
    ...(visibility === "public"
      ? { address: "ab".repeat(32) }
      : { dataMap: "AQID" }),
    blake3: "cd".repeat(32),
    contentType: "text/plain",
    mtimeMs: 1,
    name: basename(path),
    path,
    size: 100,
    uploadedAt: 1,
  });
};

let container: HTMLDivElement;
let root: Root;
let stopAsking: () => void;
const opener = jest.fn();

const titles = (): string[] => getNotices().map(({ title }) => title);

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.textContent === label ||
      element.getAttribute("aria-label") === label
  );

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const press = (label: string): void => {
  act(() => {
    button(label).dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

const ON = { askToUploadAfterChange: true, askToUploadAsked: true };

const Host = (): React.JSX.Element => {
  useAskToUpload();

  return <span />;
};

describe("asking to upload a file as it changes", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(async () => {
    const records = new Map<string, string>();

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
    await loadSyncRecords();
    jest.useFakeTimers();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <Notices />
        </ThemeProvider>
      )
    );
    stopAsking = startAskingToUpload(opener);
  });

  afterEach(() => {
    stopAsking();
    act(() => {
      getNotices().forEach(({ id }) => endNotice(id, "replaced"));
      resetSettings();
      resetUploads();
      resetSyncRecords();
      root.unmount();
    });
    container.remove();
    mockListed.clear();
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  describe("the first time a file changes", () => {
    it("asks nothing before the settings have been read with the session", () => {
      written(fileAt(NOTES));

      expect(getNotices()).toHaveLength(0);
    });

    it("asks nothing for a file only in this OS, never uploaded: it is not one to update, and the OS snapshot's save uploads it", () => {
      act(() => loadSettings({}));
      written({ ...fileAt(NOTES), state: "notUploaded" });

      expect(getNotices()).toHaveLength(0);
    });

    it("asks once whether to be asked, saying batching costs less, and waits for the answer", () => {
      act(() => loadSettings({}));
      written(fileAt(NOTES));
      written(fileAt(`${DESKTOP}/other.txt`));
      act(() => {
        jest.advanceTimersByTime(10 * NOTICE_TIMEOUT_MS);
      });

      const [question] = getNotices();

      expect(getNotices()).toHaveLength(1);
      expect([question.title, question.text]).toStrictEqual([
        "Upload files as you change them?",
        "Each upload is a separate payment; uploading several at once from Files to update costs less. You can change this in Settings.",
      ]);
      expect([question.title, question.text]).toStrictEqual([
        ASK_TITLE,
        ASK_TEXT,
      ]);
      expect(
        [...container.querySelectorAll(".notice button")].map(
          (element) => element.textContent || element.getAttribute("aria-label")
        )
      ).toStrictEqual(["Yes, ask me", "No, I'll batch", "Close"]);
    });

    it("answered Yes, ask me, asks after each change from then on, starting with the files that changed meanwhile", () => {
      act(() => loadSettings({}));
      written(fileAt(NOTES));
      press(ASK_YES);

      expect(getSettings()).toStrictEqual({
        ...DEFAULT_SETTINGS,
        ...ON,
      });
      expect(titles()).toStrictEqual(["notes.txt has changed. Upload it now?"]);
    });

    it("answered No, I'll batch, asks nothing more, of this file or the next", () => {
      act(() => loadSettings({}));
      written(fileAt(NOTES));
      press(ASK_NO);
      written(fileAt(NOTES));

      expect(getSettings()).toStrictEqual({
        ...DEFAULT_SETTINGS,
        askToUploadAsked: true,
      });
      expect(getNotices()).toHaveLength(0);
    });

    it("closed unanswered, keeps the default and is not asked again", () => {
      act(() => loadSettings({}));
      written(fileAt(NOTES));
      press("Close");
      written(fileAt(NOTES));

      expect(getSettings()).toMatchObject({
        askToUploadAfterChange: false,
        askToUploadAsked: true,
      });
      expect(getNotices()).toHaveLength(0);
    });

    it("goes once the choice is made in Settings, however many files changed meanwhile", () => {
      act(() => loadSettings({}));
      written(fileAt(NOTES));
      written(fileAt(`${DESKTOP}/other.txt`));
      act(() => {
        setSetting("askToUploadAfterChange", true);
        setSetting("askToUploadAsked", true);
      });

      expect(getNotices()).toHaveLength(0);
    });
  });

  describe("once asked to ask after each change", () => {
    beforeEach(() => {
      act(() => loadSettings(ON));
    });

    it("asks about a file that changed, with Upload, which opens Files to update with that file alone", () => {
      written(fileAt(NOTES));

      const title = titles();

      press(UPLOAD_LABEL);

      expect(title).toStrictEqual([changedTitle("notes.txt")]);
      expect(opener).toHaveBeenCalledWith(NOTES);
      expect(getNotices()).toHaveLength(0);
    });

    it("puts the question away with Later, opening nothing", () => {
      written(fileAt(NOTES));
      press(LATER_LABEL);

      expect(getNotices()).toHaveLength(0);
      expect(opener).not.toHaveBeenCalled();
    });

    it("has one notice per file: a second save replaces it", () => {
      written(fileAt(NOTES));

      const [first] = getNotices();

      written(fileAt(NOTES));

      expect(titles()).toStrictEqual([changedTitle("notes.txt")]);
      expect(getNotices()[0]).not.toBe(first);
    });

    it("keeps a file's notice a full time after its last save, not its first", () => {
      written(fileAt(NOTES));
      act(() => {
        jest.advanceTimersByTime(NOTICE_TIMEOUT_MS - 1000);
      });
      written(fileAt(NOTES));
      act(() => {
        jest.advanceTimersByTime(NOTICE_TIMEOUT_MS - 1);
      });

      const justBefore = titles();

      act(() => {
        jest.advanceTimersByTime(1);
      });

      expect(justBefore).toStrictEqual([changedTitle("notes.txt")]);
      expect(getNotices()).toHaveLength(0);
    });

    it("asks nothing of a file the network would not take", () => {
      written(fileAt(NOTES, 0), fileAt(`${DESKTOP}/two.txt`, 2));

      expect(getNotices()).toHaveLength(0);
    });

    it("asks nothing of a file only in this OS, even told of it", () => {
      written({ ...fileAt(NOTES), state: "notUploaded" });

      expect(getNotices()).toHaveLength(0);
    });

    it("asks nothing while an upload of the file is under way, and its notice goes once one starts", () => {
      written(fileAt(NOTES));

      const before = titles();

      act(() => {
        startTrackedUpload({
          name: "notes.txt",
          path: NOTES,
          size: 100,
          source: "Files to update",
        });
      });
      written(fileAt(NOTES));

      expect(before).toStrictEqual([changedTitle("notes.txt")]);
      expect(getNotices()).toHaveLength(0);
    });

    it("takes a file's notice away once the file is not to update any more", () => {
      written(fileAt(NOTES));
      unlisted(NOTES);

      expect(getNotices()).toHaveLength(0);
    });

    it("gathers the files past three in one notice, whose Upload opens Files to update with exactly them chosen", () => {
      const paths = ["a", "b", "c", "d"].map(
        (name) => `${DESKTOP}/${name}.txt`
      );

      written(...paths.slice(0, 3).map((path) => fileAt(path)));

      const three = titles();

      written(fileAt(paths[3]));

      const four = titles();

      written(fileAt(`${DESKTOP}/e.txt`), fileAt(paths[0]));
      press(UPLOAD_LABEL);

      expect(three).toStrictEqual(
        paths.slice(0, 3).map((path) => changedTitle(basename(path)))
      );
      expect(four).toStrictEqual([manyChangedTitle(4)]);
      expect(manyChangedTitle(5)).toBe(
        "5 files have changed. Upload them now?"
      );
      expect(opener.mock.calls).toStrictEqual([
        [[...paths, `${DESKTOP}/e.txt`]],
      ]);
      expect(getNotices()).toHaveLength(0);
    });

    describe("its notice that gathers files", () => {
      const paths = ["a", "b", "c", "d"].map(
        (name) => `${DESKTOP}/${name}.txt`
      );

      beforeEach(() => {
        written(...paths.map((path) => fileAt(path)));
      });

      it("counts down as its files leave the list, and its Upload opens Files to update with those left", () => {
        const four = titles();

        unlisted(paths[0]);

        const three = titles();

        press(UPLOAD_LABEL);

        expect([four, three]).toStrictEqual([
          [manyChangedTitle(4)],
          [manyChangedTitle(3)],
        ]);
        expect(opener.mock.calls).toStrictEqual([[paths.slice(1)]]);
      });

      it("lets go of a file whose upload starts", () => {
        act(() => {
          startTrackedUpload({
            name: "a.txt",
            path: paths[0],
            size: 100,
            source: "Files to update",
          });
        });

        expect(titles()).toStrictEqual([manyChangedTitle(3)]);
      });

      it("leaves the last file left its own notice, and goes once none is left", () => {
        unlisted(paths[0]);
        unlisted(paths[1]);
        unlisted(paths[2]);

        const last = titles();

        unlisted(paths[3]);

        expect(last).toStrictEqual([changedTitle("d.txt")]);
        expect(getNotices()).toHaveLength(0);
      });
    });

    it("takes every notice away once the setting is turned off, and asks nothing more", () => {
      written(fileAt(NOTES));
      act(() => setSetting("askToUploadAfterChange", false));
      written(fileAt(NOTES));

      expect(getNotices()).toHaveLength(0);
    });

    it("asks nothing once stopped", () => {
      stopAsking();
      written(fileAt(NOTES));

      expect(getNotices()).toHaveLength(0);
    });
  });

  describe("the first change to a public file", () => {
    beforeEach(() => {
      act(() => loadSettings({}));
    });

    it("asks once how its new version should go up, before whether to be asked after each change, and waits for the answer", async () => {
      await recordOf(NOTES, "public");
      await recordOf(`${DESKTOP}/other.txt`, "public");
      written(fileAt(NOTES));
      written(fileAt(`${DESKTOP}/other.txt`));

      const [question] = getNotices();

      expect(titles()).toStrictEqual([PUBLIC_FILE_TITLE, ASK_TITLE]);
      expect([
        question.title,
        question.text,
        question.persistent,
      ]).toStrictEqual([
        "A public file changed",
        "notes.txt is public on Autonomi. When your new version goes up, should it be public again, or private? You can change this in Settings › Autonomi.",
        true,
      ]);
      expect(question.text).toBe(publicFileText("notes.txt"));
      expect([
        question.action?.label,
        question.secondAction?.label,
      ]).toStrictEqual(["Keep public", "Make private"]);
      expect(getSettings().publicFileNewVersions).toBe("");
    });

    it("has Keep public make new versions go up public", async () => {
      await recordOf(NOTES, "public");
      written(fileAt(NOTES));
      press(KEEP_PUBLIC_LABEL);

      expect(getSettings().publicFileNewVersions).toBe("public");
      expect(titles()).toStrictEqual([ASK_TITLE]);
    });

    it("has Make private make them go up private", async () => {
      await recordOf(NOTES, "public");
      written(fileAt(NOTES));
      press(MAKE_PRIVATE_LABEL);

      expect(getSettings().publicFileNewVersions).toBe("private");
    });

    it("closed unanswered, keeps them public, so it is asked once", async () => {
      act(() => loadSettings({ askToUploadAsked: true }));
      await recordOf(NOTES, "public");
      written(fileAt(NOTES));
      press("Close");
      written(fileAt(NOTES));

      expect(getSettings().publicFileNewVersions).toBe("public");
      expect(getNotices()).toHaveLength(0);
    });

    it("is not asked for a private file, which stays private, nor for a file only in this OS, nor once a way was chosen", async () => {
      await recordOf(NOTES, "private");
      written(fileAt(NOTES));

      const forPrivate = titles();

      written({ ...fileAt(`${DESKTOP}/new.txt`), state: "notUploaded" });

      const forLocal = titles();

      act(() => loadSettings({ publicFileNewVersions: "private" }));
      await recordOf(`${DESKTOP}/other.txt`, "public");
      written(fileAt(`${DESKTOP}/other.txt`));

      expect(forPrivate).toStrictEqual([ASK_TITLE]);
      expect(forLocal).toStrictEqual([ASK_TITLE]);
      expect(titles()).toStrictEqual([ASK_TITLE]);
    });

    it("goes once the choice is made in Settings, which stands", async () => {
      await recordOf(NOTES, "public");
      written(fileAt(NOTES));

      const asked = titles();

      act(() => setSetting("publicFileNewVersions", "private"));

      expect(asked).toStrictEqual([PUBLIC_FILE_TITLE, ASK_TITLE]);
      expect(titles()).toStrictEqual([ASK_TITLE]);
      expect(getSettings().publicFileNewVersions).toBe("private");
    });
  });

  describe("on the desktop", () => {
    it("opens Files to update from a notice's Upload, through the OS's own opener", () => {
      stopAsking();
      act(() => loadSettings(ON));

      const host = createRoot(document.createElement("div"));

      act(() => host.render(<Host />));
      written(fileAt(NOTES));
      press(UPLOAD_LABEL);
      act(() => host.unmount());

      expect(mockOpenFilesToUpdate).toHaveBeenCalledWith(NOTES);
      expect(opener).not.toHaveBeenCalled();
    });
  });
});
