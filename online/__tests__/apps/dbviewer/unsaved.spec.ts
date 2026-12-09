import { act } from "react";
import {
  buttonByText,
  click,
  doubleClick,
  fake,
  field,
  mountWithPeople,
  otherDatabase,
  PEOPLE_FILE,
  peopleDatabase,
  pressKey,
  queryAll,
  settle,
  text,
  type,
  unmount,
} from "__tests__/apps/dbviewer/harness";
import { MODIFIED_TEXT, SAVE_LABEL } from "apps/dbviewer/RawViewer";
import { RAW_VIEWER_BUTTON } from "apps/dbviewer/SearchPage";
import {
  changedOnDiskText,
  editedAndChangedText,
  keptBothText,
  savedText,
  unsavedWhat,
} from "apps/dbviewer/useSources";


const openRaw = async (): Promise<void> => {
  await mountWithPeople();
  await click(queryAll(".recent-card")[0]);
  await settle(12);
  await click(buttonByText(RAW_VIEWER_BUTTON));

  const people = queryAll(".tree-item").find(
    (item) => item.firstChild?.textContent === "people"
  );

  if (!people) throw new Error("No table people in the tree");
  await click(people);
};

const editName = async (): Promise<void> => {
  const cell = queryAll(".grid-wrap .grid tbody tr")[0]?.querySelectorAll(
    "td"
  )[1];

  if (!cell) throw new Error("No cell to edit");
  await doubleClick(cell);
  await type(field("name, editing"), "Ada L.");
  await pressKey("Enter", field("name, editing"));
};

const unsavedTold = (): unknown[] =>
  fake()
    .requests.filter(({ method }) => method === "window.setUnsaved")
    .map(({ params }) => params);

const asked = (): unknown[] =>
  fake()
    .requests.filter(({ method }) => method === "dialog.confirm")
    .map(({ params }) => (params as { message: string }).message);

const changeFileInFolder = async (): Promise<Uint8Array> => {
  const newer = await otherDatabase();

  fake().folderFiles.set(PEOPLE_FILE, { bytes: newer, modified: Date.now() });

  return newer;
};

const handChangedFile = async (): Promise<void> => {
  const newer = await otherDatabase();

  fake().addFolderFile(PEOPLE_FILE, newer);

  const handed = fake().addFile(PEOPLE_FILE, newer);

  act(() => {
    fake().emit("open-file", { file: handed });
  });
  await settle(12);
};

describe("the OS and unsaved edits", () => {
  afterEach(unmount);

  it("hears of unsaved edits by the file's name, and that they were saved", async () => {
    await openRaw();

    expect(unsavedTold()).toStrictEqual([]);

    await editName();

    expect(text()).toContain(MODIFIED_TEXT);
    expect(unsavedTold()).toStrictEqual([{ unsaved: true, what: PEOPLE_FILE }]);

    await click(buttonByText(SAVE_LABEL));
    await settle(12);

    expect(unsavedTold()).toStrictEqual([
      { unsaved: true, what: PEOPLE_FILE },
      { unsaved: false },
    ]);
  });

  it("names what is unsaved for the OS's question", () => {
    expect(unsavedWhat([])).toBeUndefined();
    expect(unsavedWhat(["a.sqlite"])).toBe("a.sqlite");
    expect(unsavedWhat(["a.sqlite", "b.csv"])).toBe("a.sqlite and b.csv");
    expect(unsavedWhat(["a.sqlite", "b.csv", "c.json", "d.tsv"])).toBe(
      "a.sqlite, b.csv and 2 more"
    );
  });
});

describe("a save over a file that changed in the folder", () => {
  afterEach(unmount);

  it("asks first, and Cancel keeps the file as it is and the edits open", async () => {
    await openRaw();
    await editName();

    const newer = await changeFileInFolder();

    fake().confirmAnswer = false;
    await click(buttonByText(SAVE_LABEL));
    await settle(12);

    expect(asked()).toStrictEqual([changedOnDiskText(PEOPLE_FILE)]);
    expect(fake().folderFiles.get(PEOPLE_FILE)?.bytes).toBe(newer);
    expect(fake().folderFiles.has(`${PEOPLE_FILE}.bak`)).toBe(false);
    expect(text()).toContain(keptBothText(PEOPLE_FILE));
    expect(text()).toContain(MODIFIED_TEXT);
  });

  it("writes over it once agreed, the newer file kept beside, and asks no more for that version", async () => {
    await openRaw();
    await editName();

    const newer = await changeFileInFolder();

    fake().confirmAnswer = true;
    await click(buttonByText(SAVE_LABEL));
    await settle(12);

    expect(fake().folderFiles.get(`${PEOPLE_FILE}.bak`)?.bytes).toStrictEqual(
      newer
    );
    expect(fake().folderFiles.get(PEOPLE_FILE)?.bytes).not.toStrictEqual(newer);
    expect(text()).toContain(savedText(PEOPLE_FILE));

    await editName();
    await click(buttonByText(SAVE_LABEL));
    await settle(12);

    expect(asked()).toHaveLength(1);
  });

  it("asks nothing when the file is as DBViewer left it", async () => {
    await openRaw();
    await editName();
    await click(buttonByText(SAVE_LABEL));
    await settle(12);

    expect(asked()).toStrictEqual([]);
    expect(text()).toContain(savedText(PEOPLE_FILE));
  });
});

describe("a file handed again that changed since its edits began", () => {
  afterEach(unmount);

  it("asks, and keeps the edits when agreed", async () => {
    await openRaw();
    await editName();
    fake().confirmAnswer = true;
    await handChangedFile();

    expect(asked()).toStrictEqual([editedAndChangedText(PEOPLE_FILE)]);
    expect(
      queryAll(".tree-source").map((source) => source.textContent)
    ).toStrictEqual([`${PEOPLE_FILE}Modified`]);
    expect(text()).toContain(MODIFIED_TEXT);
  });

  it("opens the file as it is now on Cancel, the edits dropped", async () => {
    await openRaw();
    await editName();
    fake().confirmAnswer = false;
    await handChangedFile();

    expect(asked()).toStrictEqual([editedAndChangedText(PEOPLE_FILE)]);
    expect(
      queryAll(".tree-source").map((source) => source.textContent)
    ).toStrictEqual([PEOPLE_FILE]);
    expect(text()).not.toContain(MODIFIED_TEXT);
    expect(unsavedTold()).toStrictEqual([
      { unsaved: true, what: PEOPLE_FILE },
      { unsaved: false },
    ]);
  });

  it("keeps the edits with no question when the file is as it was", async () => {
    await openRaw();
    await editName();

    const handed = fake().addFile(PEOPLE_FILE, await peopleDatabase());

    act(() => {
      fake().emit("open-file", { file: handed });
    });
    await settle(12);

    expect(asked()).toStrictEqual([]);
    expect(text()).toContain(MODIFIED_TEXT);
  });
});
