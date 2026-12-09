import { FOLDER } from "__tests__/apps/dbviewer/fakeOs";
import {
  ADDRESS,
  button,
  buttonByText,
  click,
  doubleClick,
  fake,
  field,
  folderRecord,
  mount,
  mountWithPeople,
  OTHER_ADDRESS,
  PEOPLE_FILE,
  PEOPLE_ID,
  peopleDatabase,
  peopleRecord,
  prepareFolder,
  pressKey,
  query,
  queryAll,
  recordText,
  scene,
  selectOption,
  settle,
  text,
  type,
  unmount,
} from "__tests__/apps/dbviewer/harness";
import { DETAILS_TITLE } from "apps/dbviewer/DetailsSheet";
import { keepPending, pendingOf } from "apps/dbviewer/pendingUploads";
import { SAVE_LABEL, UPLOAD_LABEL } from "apps/dbviewer/RawViewer";
import { RAW_VIEWER_BUTTON } from "apps/dbviewer/SearchPage";
import { getSettings, loadSettings } from "apps/dbviewer/settings";
import {
  REMOVE_AND_DELETE_LABEL,
  SETTINGS_TITLE,
} from "apps/dbviewer/SettingsPage";
import { DETAILS_ITEM, UPLOAD_ITEM } from "apps/dbviewer/SourceChips";
import {
  SAVES_FIRST_TEXT,
  UPLOAD_BUTTON,
  UPLOAD_TITLE,
  UPLOADED_VERSION_TEXT,
} from "apps/dbviewer/UploadSheet";


const openPeople = async (): Promise<void> => {
  await mountWithPeople();
  await click(queryAll(".recent-card")[0]);
  await settle(12);
};

const cell = (row: number, column: number): HTMLElement =>
  queryAll(".grid-wrap .grid tbody tr")[row].querySelectorAll("td")[column];

const openMenu = async (): Promise<void> => {
  await click(button(`More for ${PEOPLE_FILE}`));
};

describe("upload new version", () => {
  afterEach(unmount);

  it("uploads the source's bytes through the OS and records the version", async () => {
    await openPeople();
    await openMenu();
    await click(buttonByText(UPLOAD_ITEM));

    expect(query('[role="dialog"]')?.textContent).toContain(UPLOAD_TITLE);

    fake().autonomi.upload.mockResolvedValue({
      address: OTHER_ADDRESS,
      size: 4096,
    });
    await click(buttonByText(UPLOAD_BUTTON));
    await settle(12);

    expect(text()).toContain(UPLOADED_VERSION_TEXT);
    expect(fake().autonomi.upload.mock.calls[0][0]).toMatchObject({
      contentType: "application/vnd.sqlite3",
      name: PEOPLE_FILE,
    });
    expect(folderRecord().sources[0]).toMatchObject({
      address: OTHER_ADDRESS,
      versions: [{ address: OTHER_ADDRESS, size: 4096 }],
    });
    expect(fake().acked).toHaveLength(1);
  });

  it("saves unsaved changes to the file first", async () => {
    await openPeople();
    await click(buttonByText(RAW_VIEWER_BUTTON));
    await click(
      queryAll(".tree-item").find(
        (item) => item.firstChild?.textContent === "people"
      ) as HTMLElement
    );
    await doubleClick(cell(0, 1));
    await type(field("name, editing"), "Ada L.");
    await pressKey("Enter", field("name, editing"));
    await click(buttonByText(UPLOAD_LABEL));

    expect(text()).toContain(SAVES_FIRST_TEXT);

    fake().autonomi.upload.mockResolvedValue({
      address: OTHER_ADDRESS,
      size: 1,
    });
    await click(buttonByText(UPLOAD_BUTTON));
    await settle(12);

    expect(fake().folderFiles.has(`${PEOPLE_FILE}.bak`)).toBe(true);
    expect(text()).toContain(UPLOADED_VERSION_TEXT);
    expect((buttonByText(SAVE_LABEL) as HTMLButtonElement).disabled).toBe(true);
  });

  it("says why when the OS refuses the upload, and records nothing", async () => {
    await openPeople();
    await openMenu();
    await click(buttonByText(UPLOAD_ITEM));
    fake().autonomi.upload.mockRejectedValue(
      Object.assign(new Error("The request was refused (cancelled)"), {
        code: "cancelled",
      })
    );
    await click(buttonByText(UPLOAD_BUTTON));
    await settle(12);

    expect(text()).toContain("Upload cancelled. Nothing was paid.");
    expect(folderRecord().sources[0].versions).toStrictEqual([]);
  });

  it("records at the next launch an upload that ended while no window heard", async () => {
    prepareFolder(
      [{ contents: await peopleDatabase(), path: PEOPLE_FILE }],
      recordText([peopleRecord()])
    );
    keepPending("dbviewer-abc", {
      at: Date.now(),
      folder: FOLDER,
      kind: "version",
      source: PEOPLE_ID,
    });
    fake().emit("launch", {
      uploads: [
        {
          address: OTHER_ADDRESS,
          at: Date.UTC(2026, 9, 31, 12),
          name: PEOPLE_FILE,
          requestId: "dbviewer-abc",
          size: 7,
        },
      ],
    });
    await mount();
    await settle(12);

    expect(folderRecord().sources[0].versions).toStrictEqual([
      { address: OTHER_ADDRESS, at: "2026-10-31T12:00:00.000Z", size: 7 },
    ]);
    expect(fake().acked).toStrictEqual(["dbviewer-abc"]);
    expect(pendingOf("dbviewer-abc")).toBeUndefined();
  });
});

describe("a source's details", () => {
  afterEach(unmount);

  it("shows the source with its address and its tables, and copies the address", async () => {
    await openPeople();
    await openMenu();
    await click(buttonByText(DETAILS_ITEM));

    const sheet = query('[role="dialog"]') as HTMLElement;

    expect(sheet.textContent).toContain(DETAILS_TITLE);
    expect(sheet.textContent).toContain(ADDRESS);
    expect(sheet.textContent).toContain("people (3 rows)");

    await click(buttonByText("Copy"));

    expect(fake().copied).toStrictEqual([ADDRESS]);
  });

  it("takes the focus as it opens, and closes with Esc", async () => {
    await openPeople();
    await openMenu();
    await click(buttonByText(DETAILS_ITEM));

    const sheet = query('[role="dialog"]') as HTMLElement;

    expect(sheet.contains(document.activeElement)).toBe(true);

    await pressKey("Escape", document.activeElement as HTMLElement);

    expect(query('[role="dialog"]')).toBeUndefined();
  });
});

describe("settings", () => {
  afterEach(() => {
    unmount();
    loadSettings();
  });

  it("shows the folder and the sources, and changes the settings", async () => {
    await openPeople();
    await click(button("Settings"));

    expect(text()).toContain(SETTINGS_TITLE);
    expect(text()).toContain(FOLDER);
    expect(query(".source-row")?.textContent).toContain(PEOPLE_FILE);

    await selectOption(queryAll("select")[0] as HTMLSelectElement, "25");
    await click(queryAll('input[type="radio"]')[1]);

    expect(getSettings()).toMatchObject({ resultsPerPage: 25, theme: "dark" });
    expect(
      (scene.container?.firstElementChild as HTMLElement | null)?.dataset.theme
    ).toBe("dark");
  });

  it("removes a source and deletes its file, and the version kept beside it, when asked", async () => {
    await openPeople();
    fake().addFolderFile(`${PEOPLE_FILE}.bak`, "the version before");
    await click(button("Settings"));
    await click(buttonByText(REMOVE_AND_DELETE_LABEL));

    expect(
      fake().requests.some(({ method }) => method === "dialog.confirm")
    ).toBe(true);
    expect(folderRecord().sources).toStrictEqual([]);
    expect(fake().folderFiles.has(PEOPLE_FILE)).toBe(false);
    expect(fake().folderFiles.has(`${PEOPLE_FILE}.bak`)).toBe(false);
  });
});
