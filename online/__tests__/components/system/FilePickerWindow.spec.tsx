import { basename, dirname } from "path";
import { act, StrictMode } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import FilePicker from "components/system/Dialogs/FilePicker";
import {
  DOCUMENTS_PATH,
  FOLDER_NOT_CHOSEN_TEXT,
  NEW_FOLDER_NOT_CHOSEN_TEXT,
  SEVERAL_FILES_HINT,
} from "components/system/Dialogs/FilePicker/functions";
import { type FilePickerRequest } from "components/system/Dialogs/FilePicker/types";
import type * as FileEntryFunctions from "components/system/Files/FileEntry/functions";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as ProcessContext from "contexts/process";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { DESKTOP_PATH } from "utils/constants";


const PICKER_ID = "FilePicker";

type FakeProcess = { closing?: boolean; filePicker?: FilePickerRequest };

const mockProcesses: Record<string, FakeProcess> = {};
const mockListeners = new Set<() => void>();
const mockEmptyProcess: FakeProcess = {};
const notifyProcesses = (): void => {
  mockListeners.forEach((listener) => listener());
};
const mockCloseWithTransition = jest.fn((id: string) => {
  delete mockProcesses[id];
  notifyProcesses();
});
const mockTitle = jest.fn();
const mockFolders = new Set<string>([
  "/",
  "/AppData",
  "/Users",
  "/Users/Public",
  "/Users/Public/AppData",
  "/Users/Public/AppData/Ant",
  DOCUMENTS_PATH,
  DESKTOP_PATH,
  `${DOCUMENTS_PATH}/Sub`,
]);
const mockFiles = new Set<string>([
  `${DOCUMENTS_PATH}/notes.txt`,
  `${DOCUMENTS_PATH}/photo.png`,
  `${DOCUMENTS_PATH}/desktop.ini`,
  `${DOCUMENTS_PATH}/Sub/deep.txt`,
  `${DESKTOP_PATH}/todo.txt`,
  "/Users/Public/AppData/Ant/index.sqlite",
]);
const mockMade: string[] = [];
type FakeStats = { isDirectory: () => boolean; mtimeMs: number; size: number };

const statOf = (path: string): FakeStats | undefined => {
  if (mockFolders.has(path)) {
    return { isDirectory: () => true, mtimeMs: 1, size: 0 };
  }
  if (mockFiles.has(path)) {
    return { isDirectory: () => false, mtimeMs: 2, size: 1234 };
  }

  return undefined;
};
const mockFs = {
  exists: jest.fn((path: string) =>
    Promise.resolve(mockFolders.has(path) || mockFiles.has(path))
  ),
  mkdir: jest.fn((path: string) => {
    mockFolders.add(path);
    mockMade.push(path);

    return Promise.resolve(true);
  }),
  readdir: jest.fn((folder: string) =>
    Promise.resolve(
      [...mockFolders, ...mockFiles]
        .filter((path) => path !== "/" && dirname(path) === folder)
        .map((path) => basename(path))
    )
  ),
  stat: jest.fn((path: string) => {
    const stats = statOf(path);

    return stats
      ? Promise.resolve(stats)
      : Promise.reject(new Error(`ENOENT: ${path}`));
  }),
  updateFolder: jest.fn(() => Promise.resolve()),
};

const mockLagging = { renders: 0 };

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcess: (id: string) =>
    mockProcesses[id] as unknown as ReturnType<
      typeof ProcessContext.getProcess
    >,
  getProcesses: () =>
    mockProcesses as unknown as ReturnType<typeof ProcessContext.getProcesses>,
  useProcess: (id: string) => {
    const { useSyncExternalStore } =
      jest.requireActual<typeof ReactModule>("react");

    return useSyncExternalStore(
      (listener) => {
        mockListeners.add(listener);

        return () => mockListeners.delete(listener);
      },
      () => {
        if (mockLagging.renders > 0) {
          mockLagging.renders -= 1;

          return mockEmptyProcess;
        }

        return mockProcesses[id] ?? mockEmptyProcess;
      }
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>;
  },
  useProcessesActions: () =>
    ({
      closeWithTransition: mockCloseWithTransition,
      title: mockTitle,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
const mockRootFs = { mntMap: { [`${DOCUMENTS_PATH}/Sub`]: {} } };

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: () =>
    mockFs as unknown as ReturnType<
      typeof FileSystemContext.useFileSystemActions
    >,
  useRootFs: () =>
    mockRootFs as unknown as ReturnType<typeof FileSystemContext.useRootFs>,
}));
jest.mock<Partial<typeof FileEntryFunctions>>(
  "components/system/Files/FileEntry/functions",
  () => ({
    getIconByFileExtension: (extension: string) => `/icons${extension}.webp`,
  })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

let container: HTMLDivElement;
let root: Root;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (strict = false): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  const tree = (
    <ThemeProvider theme={defaultTheme}>
      <FilePicker id={PICKER_ID} />
    </ThemeProvider>
  );

  act(() => {
    root.render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  });
  await settle();
};

const openPicker = (
  options: Omit<FilePickerRequest, "resolve">,
  strict = false
): { answer: jest.Mock; render: Promise<void> } => {
  const answer = jest.fn();

  mockProcesses[PICKER_ID] = {
    filePicker: { ...options, resolve: answer },
  };

  return { answer, render: render(strict) };
};

const updateProcess = async (
  process: FakeProcess | undefined
): Promise<void> => {
  if (process) mockProcesses[PICKER_ID] = process;
  else delete mockProcesses[PICKER_ID];
  await act(async () => {
    notifyProcesses();
    await Promise.resolve();
  });
  await settle();
};

const unmount = async (): Promise<void> => {
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });
  container.remove();
};

const listed = (): string[] =>
  [...container.querySelectorAll("ul.entries li button")].map(
    (element) => element.querySelector(".name")?.textContent ?? ""
  );

const entryButton = (name: string): HTMLButtonElement => {
  const match = [
    ...container.querySelectorAll<HTMLButtonElement>("ul.entries li button"),
  ].find((element) => element.querySelector(".name")?.textContent === name);

  if (!match) throw new Error(`No entry "${name}"`);

  return match;
};

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) => element.textContent?.trim() === label
  );

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const click = async (element: HTMLElement): Promise<void> => {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });
  await settle();
};

const doubleClick = async (element: HTMLElement): Promise<void> => {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await Promise.resolve();
  });
  await settle();
};

const type = async (input: HTMLInputElement, value: string): Promise<void> => {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set;

    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await Promise.resolve();
  });
  await settle();
};

const nameField = (): HTMLInputElement => {
  const input = container.querySelector<HTMLInputElement>(
    "form input[type=text]"
  );

  if (!input) throw new Error("No name field");

  return input;
};

const newFolderField = (): HTMLInputElement => {
  const input = container.querySelector<HTMLInputElement>(
    "div.new-folder input"
  );

  if (!input) throw new Error("No new folder field");

  return input;
};

const hasButton = (label: string): boolean =>
  [...container.querySelectorAll("button")].some(
    (element) => element.textContent?.trim() === label
  );

const pressKey = async (
  element: Element | null,
  key: string
): Promise<void> => {
  await act(async () => {
    element?.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key })
    );
    await Promise.resolve();
  });
  await settle();
};

const forgetMade = (): void => {
  for (const path of mockMade.splice(0)) mockFolders.delete(path);
};

const notice = (): string =>
  container.querySelector(".notice")?.textContent ?? "";

const currentFolder = (): string =>
  container.querySelector("output")?.textContent ?? "";

const answers = (answer: jest.Mock): unknown[] =>
  answer.mock.calls.map(([paths]) => paths as unknown);

describe("file picker window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockProcesses)) delete mockProcesses[key];
  });

  afterEach(async () => {
    if (root) await unmount();
    forgetMade();
  });

  it("stays open when its first render sees no record of its process yet", async () => {
    mockLagging.renders = 2;

    const { answer, render: ready } = openPicker({ mode: "open" });

    await ready;

    expect(mockCloseWithTransition).not.toHaveBeenCalled();
    expect(answer).not.toHaveBeenCalled();
  });

  it("starts in Documents, lists folders first, hides OS files and filters by type", async () => {
    const { answer, render: ready } = openPicker({
      mode: "open",
      types: [".txt"],
    });

    await ready;

    expect(currentFolder()).toBe(DOCUMENTS_PATH);
    expect(listed()).toStrictEqual(["Sub", "notes.txt"]);
    expect(mockTitle).toHaveBeenCalledWith(PICKER_ID, "Open");

    const select = container.querySelector("select");

    if (!select) throw new Error("No type filter");
    await act(async () => {
      select.value = "*";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      await Promise.resolve();
    });
    await settle();
    expect(listed()).toStrictEqual(["Sub", "notes.txt", "photo.png"]);
    expect(answer).not.toHaveBeenCalled();
  });

  it("never lists the OS's AppData, nor starts in it (the Add file window's Choose files in this OS)", async () => {
    const atHome = openPicker({ directory: "/Users/Public", mode: "open" });

    await atHome.render;

    const home = listed();

    await unmount();

    const inAppData = openPicker({
      directory: "/Users/Public/AppData/Ant",
      mode: "open",
    });

    await inAppData.render;

    expect(home).not.toContain("AppData");
    expect(home).toStrictEqual(
      expect.arrayContaining(["Desktop", "Documents"])
    );
    expect(currentFolder()).toBe(DOCUMENTS_PATH);
  });

  it("answers the chosen path once and closes, on double-click or Open", async () => {
    const { answer, render: ready } = openPicker({ mode: "open" });

    await ready;
    await doubleClick(entryButton("notes.txt"));

    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith([`${DOCUMENTS_PATH}/notes.txt`]);
    expect(mockCloseWithTransition).toHaveBeenCalledWith(PICKER_ID);

    await unmount();
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it("navigates into folders and up, and answers several files when allowed", async () => {
    const { answer, render: ready } = openPicker({
      mode: "open",
      multiple: true,
    });

    await ready;
    await doubleClick(entryButton("Sub"));
    expect(currentFolder()).toBe(`${DOCUMENTS_PATH}/Sub`);
    expect(listed()).toStrictEqual(["deep.txt"]);

    await click(button("Up"));
    expect(currentFolder()).toBe(DOCUMENTS_PATH);

    await click(entryButton("notes.txt"));
    await act(async () => {
      entryButton("photo.png").dispatchEvent(
        new MouseEvent("click", { bubbles: true, ctrlKey: true })
      );
      await Promise.resolve();
    });
    await settle();
    await click(button("Open 2 files"));

    expect(answer).toHaveBeenCalledWith([
      `${DOCUMENTS_PATH}/notes.txt`,
      `${DOCUMENTS_PATH}/photo.png`,
    ]);
  });

  it("chooses a range with Shift-click, from the file last clicked, and says how several are chosen; a picker of one file says nothing", async () => {
    const { answer, render: ready } = openPicker({
      mode: "open",
      multiple: true,
    });

    await ready;
    expect(container.querySelector(".hint")?.textContent).toBe(
      SEVERAL_FILES_HINT
    );
    expect(button("Open").className).not.toContain("choose");
    await click(entryButton("notes.txt"));
    await act(async () => {
      entryButton("photo.png").dispatchEvent(
        new MouseEvent("click", { bubbles: true, shiftKey: true })
      );
      await Promise.resolve();
    });
    await settle();
    expect(button("Open 2 files").className).toContain("choose");
    await click(button("Open 2 files"));
    expect(answer).toHaveBeenCalledWith([
      `${DOCUMENTS_PATH}/notes.txt`,
      `${DOCUMENTS_PATH}/photo.png`,
    ]);

    const single = openPicker({ mode: "open" });

    await single.render;
    expect(container.querySelector(".hint")).toBeNull();
  });

  it("asks for a file before opening, and Cancel answers null", async () => {
    const { answer, render: ready } = openPicker({ mode: "open" });

    await ready;
    await click(button("Open"));
    expect(notice()).toBe("Choose a file.");
    expect(answer).not.toHaveBeenCalled();

    await click(button("Cancel"));
    expect(answers(answer)).toHaveLength(1);
    expect(answers(answer)[0]).toBeNull();
  });

  it("takes the focus when it opens and after each change, but not once it has answered", async () => {
    const { render: ready } = openPicker({ mode: "open" });
    const outside = document.createElement("input");

    document.body.append(outside);
    await ready;

    const picker = container.firstElementChild;

    expect(document.activeElement).toBe(picker);

    outside.focus();
    await updateProcess({ ...mockProcesses[PICKER_ID] });
    expect(document.activeElement).toBe(picker);

    outside.focus();
    await click(button("Cancel"));
    expect(mockCloseWithTransition).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it("does not take the focus back while the OS closes it (closing flag)", async () => {
    const { render: ready } = openPicker({ mode: "open" });
    const outside = document.createElement("input");

    document.body.append(outside);
    await ready;
    mockCloseWithTransition.mockImplementationOnce((id: string) => {
      mockProcesses[id] = { ...mockProcesses[id], closing: true };
      notifyProcesses();
    });
    outside.focus();
    await updateProcess({ ...mockProcesses[PICKER_ID], closing: true });
    expect(mockCloseWithTransition).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it("answers null when the OS closes the window (closing flag), once", async () => {
    const { answer, render: ready } = openPicker({ mode: "open" });

    await ready;
    expect(answer).not.toHaveBeenCalled();

    await updateProcess({ ...mockProcesses[PICKER_ID], closing: true });
    expect(answers(answer)[0]).toBeNull();

    await updateProcess(undefined);
    await unmount();
    expect(answers(answer)).toHaveLength(1);
  });

  it("answers null when the process is gone without the flag, not on a StrictMode remount", async () => {
    const { answer, render: ready } = openPicker({ mode: "open" }, true);

    await ready;
    expect(answer).not.toHaveBeenCalled();
    expect(mockCloseWithTransition).not.toHaveBeenCalled();
    expect(listed()).toStrictEqual(["Sub", "notes.txt", "photo.png"]);

    delete mockProcesses[PICKER_ID];
    await unmount();
    expect(answers(answer)).toHaveLength(1);
    expect(answers(answer)[0]).toBeNull();
  });

  it("answers null when the window closes from the title bar (process removed)", async () => {
    const { answer, render: ready } = openPicker({ mode: "open" });

    await ready;
    await act(async () => {
      mockCloseWithTransition(PICKER_ID);
      await Promise.resolve();
    });
    await unmount();
    expect(answers(answer)).toHaveLength(1);
    expect(answers(answer)[0]).toBeNull();
  });

  it("shows the request's title and default name in save mode, and checks the name", async () => {
    const { answer, render: ready } = openPicker({
      defaultName: "drawing.png",
      mode: "save",
      title: "Paint wants to save a file",
      types: [".png"],
    });

    await ready;
    expect(mockTitle).toHaveBeenCalledWith(
      PICKER_ID,
      "Paint wants to save a file"
    );
    expect(nameField().value).toBe("drawing.png");

    await type(nameField(), "sub/evil");
    await click(button("Save"));
    expect(notice()).toBe("A file name cannot contain slashes.");
    expect(answer).not.toHaveBeenCalled();
  });

  it("adds the type to the typed name and asks before replacing a file", async () => {
    const { answer, render: ready } = openPicker({
      mode: "save",
      types: [".png"],
    });

    await ready;
    await type(nameField(), "photo");
    await click(button("Save"));
    expect(container.querySelector(".replace h2")?.textContent).toBe(
      "Replace photo.png?"
    );
    expect(answer).not.toHaveBeenCalled();

    await click(button("Replace"));
    expect(answer).toHaveBeenCalledWith([`${DOCUMENTS_PATH}/photo.png`]);
  });

  it("saves a new name straight away", async () => {
    const { answer, render: ready } = openPicker({
      mode: "save",
      types: [".png"],
    });

    await ready;
    await type(nameField(), "fresh");
    await click(button("Save"));
    expect(container.querySelector(".replace")).toBeNull();
    expect(answer).toHaveBeenCalledWith([`${DOCUMENTS_PATH}/fresh.png`]);
  });

  it("keeps the focus in the name field while it is typed in", async () => {
    const { render: ready } = openPicker({ mode: "save", types: [".png"] });

    await ready;
    await act(async () => {
      nameField().focus();
      await Promise.resolve();
    });
    await type(nameField(), "fresh");

    expect(document.activeElement).toBe(nameField());
  });

  it("makes a folder in save mode and saves into it; open mode makes none", async () => {
    const { answer, render: ready } = openPicker({
      mode: "save",
      types: [".png"],
    });

    await ready;
    await click(button("New folder"));

    const offered = newFolderField().value;

    await type(newFolderField(), "Drafts");
    await pressKey(newFolderField(), "Enter");

    expect([offered, currentFolder(), listed()]).toStrictEqual([
      "New folder",
      `${DOCUMENTS_PATH}/Drafts`,
      [],
    ]);
    expect(mockFs.mkdir).toHaveBeenCalledWith(`${DOCUMENTS_PATH}/Drafts`);
    expect(mockFs.updateFolder).toHaveBeenCalledWith(DOCUMENTS_PATH, "Drafts");

    await type(nameField(), "sketch");
    await click(button("Save"));

    expect(answer).toHaveBeenCalledWith([
      `${DOCUMENTS_PATH}/Drafts/sketch.png`,
    ]);

    await unmount();
    await openPicker({ mode: "open" }).render;

    expect(hasButton("New folder")).toBe(false);
  });

  it("closes a window that has no request", async () => {
    mockProcesses[PICKER_ID] = {};
    await render();
    expect(mockCloseWithTransition).toHaveBeenCalledWith(PICKER_ID);
  });
});

describe("file picker window, choosing a folder", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockProcesses)) delete mockProcesses[key];
  });

  afterEach(async () => {
    if (root) await unmount();
    forgetMade();
  });

  it("starts where it is asked, lists folders only and says why the app asks", async () => {
    const { render: ready } = openPicker({
      directory: DOCUMENTS_PATH,
      mode: "folder",
      reason: "Demo App says: For videos.",
      title: "Demo App wants a folder",
    });

    await ready;

    expect(currentFolder()).toBe(DOCUMENTS_PATH);
    expect(listed()).toStrictEqual(["Sub"]);
    expect(container.querySelector(".reason")?.textContent).toBe(
      "Demo App says: For videos."
    );
    expect(mockTitle).toHaveBeenCalledWith(
      PICKER_ID,
      "Demo App wants a folder"
    );
  });

  it("answers the folder on show with Choose this folder, once", async () => {
    const { answer, render: ready } = openPicker({
      directory: DESKTOP_PATH,
      mode: "folder",
    });

    await ready;
    await click(button("Choose this folder"));

    expect(answers(answer)).toStrictEqual([[DESKTOP_PATH]]);
    expect(mockCloseWithTransition).toHaveBeenCalledWith(PICKER_ID);
  });

  it("goes into a folder on double-click, and chooses that one", async () => {
    const { answer, render: ready } = openPicker({
      directory: "/Users/Public",
      mode: "folder",
    });

    await ready;
    await doubleClick(entryButton("Desktop"));

    expect(currentFolder()).toBe(DESKTOP_PATH);
    expect(answer).not.toHaveBeenCalled();

    await click(button("Choose this folder"));

    expect(answers(answer)).toStrictEqual([[DESKTOP_PATH]]);
  });

  it("chooses no folder an app may not be given (outside the home, or mounted), saying why at once", async () => {
    const { answer, render: ready } = openPicker({
      directory: "/Users",
      mode: "folder",
    });

    await ready;

    const said = notice();

    await click(button("Choose this folder"));
    await doubleClick(entryButton("Public"));
    await doubleClick(entryButton("Documents"));
    await doubleClick(entryButton("Sub"));
    await click(button("Choose this folder"));

    expect(said).toBe(FOLDER_NOT_CHOSEN_TEXT);
    expect(currentFolder()).toBe(`${DOCUMENTS_PATH}/Sub`);
    expect(notice()).toBe(FOLDER_NOT_CHOSEN_TEXT);
    expect(answer).not.toHaveBeenCalled();
    expect(FOLDER_NOT_CHOSEN_TEXT).not.toMatch(/mounted/);
  });

  it("chooses a folder of the list selected with one click, by its name", async () => {
    const { answer, render: ready } = openPicker({
      directory: "/Users/Public",
      mode: "folder",
    });

    await ready;

    const before = notice();

    await click(entryButton("Desktop"));
    await click(button("Choose Desktop"));

    expect(before).toBe(FOLDER_NOT_CHOSEN_TEXT);
    expect(answers(answer)).toStrictEqual([[DESKTOP_PATH]]);
  });

  it("makes a folder named after the app with New folder, goes into it, and chooses it", async () => {
    const { answer, render: ready } = openPicker({
      defaultName: "Demo App",
      directory: "/Users/Public",
      mode: "folder",
      title: "Demo App wants a folder",
    });

    await ready;
    await click(button("New folder"));

    expect([newFolderField().value, document.activeElement]).toStrictEqual([
      "Demo App",
      newFolderField(),
    ]);

    await click(button("Create"));

    expect([
      mockFs.mkdir.mock.calls,
      mockFs.updateFolder.mock.calls,
    ]).toStrictEqual([
      [["/Users/Public/Demo App"]],
      [["/Users/Public", "Demo App"]],
    ]);
    expect([currentFolder(), listed(), notice()]).toStrictEqual([
      "/Users/Public/Demo App",
      [],
      "",
    ]);

    await click(button("Choose this folder"));

    expect(answers(answer)).toStrictEqual([["/Users/Public/Demo App"]]);
  });

  it("takes a name of its own with Enter, and says what cannot be a folder's name", async () => {
    const { render: ready } = openPicker({
      directory: DOCUMENTS_PATH,
      mode: "folder",
    });

    await ready;
    await click(button("New folder"));

    const offered = newFolderField().value;
    const said: string[] = [];

    for (const name of ["Sub", "a/b", "Films.zip", ""]) {
      // eslint-disable-next-line no-await-in-loop
      await type(newFolderField(), name);
      // eslint-disable-next-line no-await-in-loop
      await pressKey(newFolderField(), "Enter");
      said.push(notice());
    }

    await type(newFolderField(), "Films");
    await pressKey(newFolderField(), "Enter");

    expect(offered).toBe("New folder");
    expect(said).toStrictEqual([
      "A file or folder has that name already.",
      "A folder name cannot contain slashes.",
      "A folder cannot be named like an archive (.zip).",
      "Type a folder name.",
    ]);
    expect(mockFs.mkdir).toHaveBeenCalledTimes(1);
    expect(currentFolder()).toBe(`${DOCUMENTS_PATH}/Films`);
  });

  it("makes no folder where one could not be chosen, and says when the OS refuses", async () => {
    const { answer, render: ready } = openPicker({
      directory: "/Users",
      mode: "folder",
    });

    await ready;
    await click(button("New folder"));
    await type(newFolderField(), "Mine");
    await click(button("Create"));

    const outsideHome = [notice(), mockFs.mkdir.mock.calls.length];

    await doubleClick(entryButton("Public"));
    mockFs.mkdir.mockRejectedValueOnce(new Error("EACCES"));
    await click(button("Create"));

    expect(outsideHome).toStrictEqual([NEW_FOLDER_NOT_CHOSEN_TEXT, 0]);
    expect(mockFs.mkdir).toHaveBeenCalledWith("/Users/Public/Mine");
    expect([notice(), currentFolder()]).toStrictEqual([
      "The folder could not be made here.",
      "/Users/Public",
    ]);
    expect(answer).not.toHaveBeenCalled();
  });

  it("takes the row away on Escape or New folder again, keeping the dialog", async () => {
    const { render: ready } = openPicker({
      directory: DESKTOP_PATH,
      mode: "folder",
    });

    await ready;
    await click(button("New folder"));
    await pressKey(newFolderField(), "Escape");

    const afterEscape = [
      container.querySelector("div.new-folder") === null,
      mockCloseWithTransition.mock.calls.length,
    ];

    await click(button("New folder"));

    const shownAgain = container.querySelector("div.new-folder") !== null;

    await click(button("New folder"));

    expect(afterEscape).toStrictEqual([true, 0]);
    expect(shownAgain).toBe(true);
    expect(container.querySelector("div.new-folder")).toBeNull();

    await pressKey(container.firstElementChild, "Escape");

    expect(mockCloseWithTransition).toHaveBeenCalledWith(PICKER_ID);
  });
});
