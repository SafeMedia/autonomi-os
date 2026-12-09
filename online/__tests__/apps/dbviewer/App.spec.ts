import { act } from "react";
import { FOLDER, osError } from "__tests__/apps/dbviewer/fakeOs";
import {
  ADDRESS,
  button,
  buttonByText,
  chipNames,
  chooseFile,
  click,
  doubleClick,
  fake,
  field,
  folderRecord,
  mount,
  mountInOs,
  mountWithPeople,
  OTHER_ADDRESS,
  otherDatabase,
  PEOPLE_FILE,
  peopleDatabase,
  peopleRecord,
  prepareFolder,
  pressKey,
  query,
  queryAll,
  recordText,
  scene,
  searchField,
  selectOption,
  serveFile,
  settle,
  submit,
  text,
  type,
  unmount,
} from "__tests__/apps/dbviewer/harness";
import {
  ADD_TITLE,
  ADDRESS_TAB,
  CHECK_LABEL,
  COMPUTER_TAB,
  OS_TAB,
} from "apps/dbviewer/AddSourcesSheet";
import { NOT_IN_OS_TEXT } from "apps/dbviewer/App";
import { notDatabaseText } from "apps/dbviewer/download";
import { MODIFIED_TEXT } from "apps/dbviewer/RawViewer";
import {
  ADD_SOURCES_BUTTON,
  ALL_TABLES_LABEL,
  HINTS,
  NEXT_LABEL,
  noResultsText,
  RAW_VIEWER_BUTTON,
} from "apps/dbviewer/SearchPage";
import {
  COPY_ADDRESS_ITEM,
  DETAILS_ITEM,
  RAW_VIEWER_ITEM,
  REDOWNLOAD_ITEM,
  REMOVE_ITEM,
  UPLOAD_ITEM,
} from "apps/dbviewer/SourceChips";
import {
  ADDRESS_PLACEHOLDER,
  CHOOSE_FOLDER_LABEL,
  CHOOSE_FOLDER_TITLE,
  folderHintText,
  INVALID_ADDRESS_TEXT,
  OPEN_IN_OS_LABEL,
  OPEN_LABEL,
  RECENT_TITLE,
  WITHOUT_FOLDER_LABEL,
} from "apps/dbviewer/StartPage";
import { THEME_TOKENS } from "apps/dbviewer/theme";
import { NO_FOLDER_NOTE, notDatabaseFileText } from "apps/dbviewer/useSources";


const addressField = (): HTMLInputElement =>
  query(`input[placeholder="${ADDRESS_PLACEHOLDER}"]`) as HTMLInputElement;

const openPeople = async (): Promise<void> => {
  await mountWithPeople();
  await click(queryAll(".recent-card")[0]);
  await settle(12);
};

const openByAddress = async (address: string): Promise<void> => {
  await type(addressField(), address);
  await click(buttonByText(OPEN_LABEL));
  await settle(12);
};

describe("the shell of DBViewer", () => {
  afterEach(unmount);

  it("draws the start screen in the light theme, SQLite loaded inside the window", async () => {
    const app = await mountInOs({ "files.folder": true }, true);

    await settle(12);

    expect(app.dataset.theme).toBe("light");
    expect(app.querySelector(".wordmark")?.textContent).toBe("DBViewer");
    expect(
      [...app.querySelectorAll(".kind-chip")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual(["SQLite", "CSV", "TSV", "JSON", "JSON Lines", "XLSX"]);
    expect(text()).toMatch(/SQLite 3\.\d+\.\d+ ready/);
  });

  it("says it runs inside the OS when window.os is missing", async () => {
    await mount();

    expect(text()).toContain(NOT_IN_OS_TEXT);
  });

  it("gives both themes every token of the design", () => {
    expect(Object.keys(THEME_TOKENS.dark).sort()).toStrictEqual(
      Object.keys(THEME_TOKENS.light).sort()
    );
    expect(THEME_TOKENS.light["--dv-accent"]).toBe("#1A73E8");
  });
});

describe("the start screen", () => {
  afterEach(unmount);

  it("asks for a folder first, and shows the form once one is chosen", async () => {
    await mountInOs({ "files.folder": true });

    expect(text()).toContain(CHOOSE_FOLDER_TITLE);

    await click(buttonByText(CHOOSE_FOLDER_LABEL));

    expect(
      fake().requests.find(({ method }) => method === "pick.folder")?.params
    ).toMatchObject({
      suggested: FOLDER,
    });
    expect(query(`input[placeholder="${ADDRESS_PLACEHOLDER}"]`)).toBeDefined();
    expect(text()).not.toContain(NO_FOLDER_NOTE);
    expect(text()).toContain(folderHintText(FOLDER));
  });

  it("goes on without a folder when asked, saying the sources are kept while the window is open", async () => {
    await mountInOs({ "files.folder": true });
    await click(buttonByText(WITHOUT_FOLDER_LABEL));

    expect(query(`input[placeholder="${ADDRESS_PLACEHOLDER}"]`)).toBeDefined();
    expect(text()).toContain(NO_FOLDER_NOTE);
    expect(text()).toContain(folderHintText());
  });

  it("refuses an address that is none", async () => {
    await mountInOs({ "files.folder": true }, true);
    await openByAddress("not an address");

    expect(text()).toContain(INVALID_ADDRESS_TEXT);
    expect(fake().autonomi.head).not.toHaveBeenCalled();
  });

  it("downloads a database by its address into the folder, records it and shows the search page", async () => {
    await mountInOs({ "files.folder": true }, true);
    serveFile("application/vnd.sqlite3", await peopleDatabase());
    await openByAddress(`autonomi://${ADDRESS}`);

    const file = `${ADDRESS.slice(0, 8)}.sqlite`;

    expect(fake().autonomi.download).toHaveBeenCalledWith(
      ADDRESS,
      expect.objectContaining({ maxBytes: 1_000_000_000 })
    );
    expect(fake().folderFiles.has(file)).toBe(true);
    expect(folderRecord().sources).toMatchObject([
      { address: ADDRESS, file, inSearch: true, kind: "sqlite", name: file },
    ]);
    expect(chipNames()).toStrictEqual([file]);
    expect(text()).toContain("SQLite");
  });

  it("refuses what the OS says is a video, with no download", async () => {
    await mountInOs({ "files.folder": true }, true);
    fake().autonomi.head.mockResolvedValue({
      contentType: "video/mp4",
      size: 1000,
    });
    await openByAddress(ADDRESS);

    expect(text()).toContain(notDatabaseText("video/mp4"));
    expect(fake().autonomi.download).not.toHaveBeenCalled();
    expect(fake().folderFiles.size).toBe(0);
  });

  it("refuses what the OS says is a PDF by its type, with no download", async () => {
    await mountInOs({ "files.folder": true }, true);
    fake().autonomi.head.mockResolvedValue({
      contentType: "application/pdf",
      size: 183_550,
    });
    await openByAddress(ADDRESS);

    expect(text()).toContain(notDatabaseText("application/pdf"));
    expect(fake().autonomi.download).not.toHaveBeenCalled();
    expect(fake().folderFiles.size).toBe(0);
  });

  it("forgets what went wrong last once the field changes", async () => {
    await mountInOs({ "files.folder": true }, true);
    fake().autonomi.head.mockRejectedValue(
      osError("not-found", "Not found on the Autonomi network")
    );
    await openByAddress(ADDRESS);

    expect(text()).toContain("Not found on the Autonomi network.");

    await openByAddress("not an address");

    expect(text()).toContain(INVALID_ADDRESS_TEXT);
    expect(text()).not.toContain("Not found on the Autonomi network.");
  });

  it("opens the file the window was launched with, told its address, and shows the search page", async () => {
    prepareFolder();

    const file = fake().addFile(
      `DBViewer-${ADDRESS.slice(0, 8)}.sqlite`,
      await peopleDatabase()
    );

    fake().emit("launch", { arguments: [`autonomi://${ADDRESS}`], file });
    await mount();
    await settle(12);

    expect(chipNames()).toStrictEqual([
      `DBViewer-${ADDRESS.slice(0, 8)}.sqlite`,
    ]);
    expect(folderRecord().sources[0]).toMatchObject({
      address: ADDRESS,
      kind: "sqlite",
    });
    expect(query(".search")).toBeDefined();
  });

  it("opens a file handed to the running window by its name in the folder, with its address, copying nothing", async () => {
    await openPeople();

    const name = `DBViewer-${ADDRESS.slice(0, 8)}.sqlite`;

    fake().addFolderFile(name, await peopleDatabase());
    const handed = fake().addFile(name, await peopleDatabase());

    act(() => {
      fake().emit("open-file", {
        arguments: [`autonomi://${ADDRESS}`],
        file: handed,
      });
    });
    await settle(12);

    expect(chipNames()).toStrictEqual([PEOPLE_FILE, name]);
    expect(
      [...fake().folderFiles.keys()].filter((path) =>
        path.startsWith("DBViewer-")
      )
    ).toStrictEqual([name]);
    expect(
      folderRecord().sources.find((source) => source.file === name)
    ).toMatchObject({ address: ADDRESS });

    const again = fake().addFile(name, await peopleDatabase());

    act(() => {
      fake().emit("open-file", { file: again });
    });
    await settle(12);

    expect(chipNames()).toStrictEqual([PEOPLE_FILE, name]);
    expect(
      fake().folderFiles.has(`DBViewer-${ADDRESS.slice(0, 8)} (2).sqlite`)
    ).toBe(false);
  });

  it("copies a file handed to the window that has a folder file's name and size but other bytes, and writes nothing over the folder's", async () => {
    await openPeople();

    const name = `DBViewer-${ADDRESS.slice(0, 8)}.sqlite`;
    const kept = await peopleDatabase();
    const other = await otherDatabase();

    expect(other).toHaveLength(kept.length);

    fake().addFolderFile(name, kept);

    const handed = fake().addFile(name, other);

    act(() => {
      fake().emit("open-file", { file: handed });
    });
    await settle(12);

    expect(chipNames()).toStrictEqual([
      PEOPLE_FILE,
      `DBViewer-${ADDRESS.slice(0, 8)} (2).sqlite`,
    ]);
    expect(fake().folderFiles.get(name)?.bytes).toStrictEqual(kept);
    expect(
      [...fake().folderFiles.keys()]
        .filter((path) => path.startsWith("DBViewer-"))
        .sort()
    ).toStrictEqual([`DBViewer-${ADDRESS.slice(0, 8)} (2).sqlite`, name]);
  });

  it("keeps the unsaved edits of a source when the OS hands its file again", async () => {
    await openPeople();
    await click(buttonByText(RAW_VIEWER_BUTTON));
    await click(
      queryAll(".tree-item").find(
        (item) => item.firstChild?.textContent === "people"
      ) as HTMLElement
    );
    await doubleClick(
      queryAll(".grid-wrap .grid tbody tr")[0].querySelectorAll("td")[1]
    );
    await type(field("name, editing"), "Ada L.");
    await pressKey("Enter", field("name, editing"));

    expect(text()).toContain(MODIFIED_TEXT);

    const handed = fake().addFile(PEOPLE_FILE, await peopleDatabase());

    act(() => {
      fake().emit("open-file", { file: handed });
    });
    await settle(12);

    expect(
      queryAll(".tree-source").map((source) => source.textContent)
    ).toStrictEqual([`${PEOPLE_FILE}Modified`]);
    expect(fake().folderFiles.has("people (2).sqlite")).toBe(false);
    expect(text()).toContain(MODIFIED_TEXT);
  });

  it("reads an open source again when its file is handed again and it has no unsaved edits", async () => {
    await openPeople();
    await type(searchField(), "zed");

    expect(queryAll(".result")).toHaveLength(0);

    const other = await otherDatabase();

    fake().addFolderFile(PEOPLE_FILE, other);

    const handed = fake().addFile(PEOPLE_FILE, other);

    act(() => {
      fake().emit("open-file", { file: handed });
    });
    await settle(12);
    await type(searchField(), "zed");

    expect(chipNames()).toStrictEqual([PEOPLE_FILE]);
    expect(queryAll(".result")).toHaveLength(1);
    expect(fake().folderFiles.has("people (2).sqlite")).toBe(false);
  });

  it("opens a recorded source from its card with no download", async () => {
    await mountWithPeople();

    expect(text()).toContain(RECENT_TITLE);

    expect(query(".recent-card")?.textContent).toContain(PEOPLE_FILE);

    await click(queryAll(".recent-card")[0]);
    await settle(12);

    expect(fake().autonomi.download).not.toHaveBeenCalled();
    expect(chipNames()).toStrictEqual([PEOPLE_FILE]);
    expect(text()).toContain("3 tables, 30 rows");
  });

  it("opens a file of the folder from the OS's dialog by its path, nothing copied", async () => {
    prepareFolder([
      { contents: "id,name\n1,Ann\n2,Bob\n", path: "lists/trips.csv" },
    ]);
    fake().emit("launch", {});
    await mount();
    fake().picks.push(fake().pickedInFolder("lists/trips.csv"));
    await click(buttonByText(OPEN_IN_OS_LABEL));
    await settle(12);

    expect(chipNames()).toStrictEqual(["trips.csv"]);
    expect(folderRecord().sources).toMatchObject([
      { file: "lists/trips.csv", kind: "csv" },
    ]);
    expect([...fake().folderFiles.keys()].sort()).toStrictEqual([
      "DBViewer.json",
      "lists/trips.csv",
    ]);
  });

  it("copies a file of this computer into the folder and opens it", async () => {
    await mountInOs({ "files.folder": true }, true);
    await chooseFile(
      field("Database file of this computer"),
      "list.csv",
      "a,b\n1,2\n"
    );

    expect(fake().folderFiles.has("list.csv")).toBe(true);
    expect(chipNames()).toStrictEqual(["list.csv"]);
    expect(folderRecord().sources).toMatchObject([
      { file: "list.csv", kind: "csv" },
    ]);
  });

  it("refuses a file that is no database", async () => {
    await mountInOs({ "files.folder": true }, true);
    fake().picks.push({ ...fake().addFile("notes.txt", "hello there") });
    await click(buttonByText(OPEN_IN_OS_LABEL));

    expect(text()).toContain(notDatabaseFileText("notes.txt"));
    expect(chipNames()).toStrictEqual([]);
  });
});

describe("the search page", () => {
  afterEach(unmount);

  it("shows the overview with the box empty, and finds rows as the user types", async () => {
    await openPeople();

    expect(query(".source-card")?.textContent).toContain(PEOPLE_FILE);

    await type(searchField(), "ada");

    expect(
      queryAll(".crumbs").map((crumbs) => crumbs.textContent)
    ).toStrictEqual([`${PEOPLE_FILE} › people › row 1`]);
    expect(query(".result-title")?.textContent).toBe("Ada");
    expect(query(".snippet")?.innerHTML).toContain("<b>Ada</b>");
    expect(text()).toContain("1 result (");
  });

  it("marks the words in the snippet and names the other columns that hold them", async () => {
    await openPeople();
    await type(searchField(), "engines rowing");

    expect(queryAll(".result")).toHaveLength(0);

    await type(searchField(), "brian rowing");

    expect(query(".result-title")?.textContent).toBe("Brian");
    expect(query(".result-cols")?.textContent).toBe("also in: note");
  });

  it("says when nothing is found, with the hints", async () => {
    await openPeople();
    await type(searchField(), "zzzz");

    expect(text()).toContain(noResultsText("zzzz"));
    expect(text()).toContain(HINTS[0]);
  });

  it("pages the results, ten a page", async () => {
    await openPeople();
    await type(searchField(), "apple");

    expect(text()).toContain("25 results (");
    expect(queryAll(".result")).toHaveLength(10);

    await click(buttonByText(NEXT_LABEL));

    expect(queryAll(".crumbs")[0].textContent).toBe(
      `${PEOPLE_FILE} › notes › row 11`
    );
    expect(query('.pager [aria-current="page"]')?.textContent).toBe("2");
  });

  it("keeps the query in the folder's recent with Enter, and leaves a source out when its chip is off", async () => {
    await openPeople();
    await type(searchField(), "two");
    await submit(searchField());

    expect(folderRecord().recent).toStrictEqual(["two"]);
    expect(queryAll(".result")).toHaveLength(1);

    await click(button(PEOPLE_FILE));

    expect(query(".chip")?.className).toContain("off");
    expect(queryAll(".result")).toHaveLength(0);
    expect(folderRecord().sources[0].inSearch).toBe(false);
  });

  it("narrows the search to one table with the filter", async () => {
    await openPeople();
    await type(searchField(), "two");

    const select = query("#table-filter") as HTMLSelectElement;

    expect(
      [...select.options].map(({ textContent }) => textContent)
    ).toStrictEqual([ALL_TABLES_LABEL, "notes", "pairs", "people"]);

    await selectOption(select, "people");

    expect(text()).toContain(noResultsText("two"));
  });

  it("focuses the box with / and clears it with Esc", async () => {
    await openPeople();
    await pressKey("/");

    expect(document.activeElement).toBe(searchField());

    await type(searchField(), "ada");
    await pressKey("Escape", searchField());

    expect(searchField().value).toBe("");
    expect(query(".source-card")).toBeDefined();
  });

  it("walks back and forward through the views with the bar's buttons", async () => {
    await openPeople();
    await click(buttonByText(RAW_VIEWER_BUTTON));

    expect(query(".toolbar h1")).toBeDefined();

    await click(button("Back"));

    expect(buttonByText(RAW_VIEWER_BUTTON)).toBeDefined();

    await click(button("Forward"));

    expect(query(".toolbar h1")?.textContent).toContain(PEOPLE_FILE);
  });

  it("goes to the raw viewer's place from a result, and back", async () => {
    await openPeople();
    await type(searchField(), "ada");
    await click(query(".result-title") as HTMLElement);

    expect(query(".toolbar h1")?.textContent).toBe(`people · ${PEOPLE_FILE}`);

    await click(buttonByText("Search"));

    expect(searchField().value).toBe("");
    expect(buttonByText(RAW_VIEWER_BUTTON)).toBeDefined();
  });
});

describe("the Add sources sheet", () => {
  afterEach(unmount);

  it("adds a second source by its address through the sheet, which then closes", async () => {
    await openPeople();
    await click(buttonByText(ADD_SOURCES_BUTTON));

    expect(text()).toContain(ADD_TITLE);

    serveFile("text/csv", "city,country\nLisbon,PT\n");
    await type(field("Autonomi address"), OTHER_ADDRESS);
    await click(buttonByText(CHECK_LABEL));

    expect(text()).toContain("A file of");

    await click(buttonByText("Add"));
    await settle(12);

    expect(query('[role="dialog"]')).toBeUndefined();
    expect(chipNames()).toStrictEqual([
      PEOPLE_FILE,
      `${OTHER_ADDRESS.slice(0, 8)}.csv`,
    ]);
    expect(folderRecord().sources).toHaveLength(2);
  });

  it("says what Check finds of a file that is no database, and does not add it", async () => {
    await openPeople();
    await click(buttonByText(ADD_SOURCES_BUTTON));
    fake().autonomi.head.mockResolvedValue({
      contentType: "image/png",
      size: 10,
    });
    await type(field("Autonomi address"), OTHER_ADDRESS);
    await click(buttonByText(CHECK_LABEL));

    expect(text()).toContain(notDatabaseText("image/png"));
    expect((buttonByText("Add") as HTMLButtonElement).disabled).toBe(true);
  });

  it("has the OS's dialog and this computer's files on their tabs, and closes with Esc", async () => {
    await openPeople();
    await click(buttonByText(ADD_SOURCES_BUTTON));

    expect(
      queryAll('[role="tab"]').map((tab) => tab.textContent)
    ).toStrictEqual([ADDRESS_TAB, OS_TAB, COMPUTER_TAB]);

    await click(buttonByText(OS_TAB));
    fake().picks.push(fake().pickedInFolder(PEOPLE_FILE));
    await click(buttonByText("Choose a file in this OS…"));
    await settle(12);

    expect(chipNames()).toStrictEqual([PEOPLE_FILE]);

    await click(buttonByText(ADD_SOURCES_BUTTON));
    await pressKey("Escape", field("Autonomi address"));

    expect(query('[role="dialog"]')).toBeUndefined();
  });
});

describe("a source's menu", () => {
  afterEach(unmount);

  it("offers the details, the raw viewer, a new download, an upload, the address and Remove", async () => {
    await openPeople();
    await click(button(`More for ${PEOPLE_FILE}`));

    expect(
      queryAll('[role="menu"] [role="menuitem"]').map(
        (item) => item.textContent
      )
    ).toStrictEqual([
      DETAILS_ITEM,
      RAW_VIEWER_ITEM,
      REDOWNLOAD_ITEM,
      UPLOAD_ITEM,
      COPY_ADDRESS_ITEM,
      REMOVE_ITEM,
    ]);

    await click(buttonByText(COPY_ADDRESS_ITEM));

    expect(fake().copied).toStrictEqual([ADDRESS]);
  });

  it("removes a source when the user agrees, keeping its file", async () => {
    await openPeople();
    await click(button(`More for ${PEOPLE_FILE}`));
    await click(buttonByText(REMOVE_ITEM));

    expect(
      fake().requests.some(({ method }) => method === "dialog.confirm")
    ).toBe(true);
    expect(chipNames()).toStrictEqual([]);
    expect(folderRecord().sources).toStrictEqual([]);
    expect(fake().folderFiles.has(PEOPLE_FILE)).toBe(true);
  });

  it("downloads the file again over the one in the folder", async () => {
    await openPeople();

    const before = fake().folderFiles.get(PEOPLE_FILE)?.modified;

    serveFile("application/vnd.sqlite3", await peopleDatabase());
    await click(button(`More for ${PEOPLE_FILE}`));
    await click(buttonByText(REDOWNLOAD_ITEM));
    await settle(12);

    expect(fake().autonomi.download).toHaveBeenCalledWith(
      ADDRESS,
      expect.anything()
    );
    expect(fake().folderFiles.get(PEOPLE_FILE)?.modified).not.toBe(before);
    expect(chipNames()).toStrictEqual([PEOPLE_FILE]);
    expect(scene.container?.querySelector(".chip.failed")).toBeNull();
  });

  it("keeps a recorded file that is gone from the folder as a problem, not a crash", async () => {
    prepareFolder([], recordText([peopleRecord()]));
    fake().emit("launch", {});
    await mount();
    await click(queryAll(".recent-card")[0]);

    expect(text()).toContain(`${PEOPLE_FILE} is no longer in the folder`);
    expect(chipNames()).toStrictEqual([]);
  });
});
