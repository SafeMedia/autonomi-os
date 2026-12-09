import {
  buttonByText,
  chooseFile,
  click,
  doubleClick,
  fake,
  field,
  folderRecord,
  mountInOs,
  mountWithPeople,
  PEOPLE_FILE,
  pressKey,
  query,
  queryAll,
  searchField,
  settle,
  text,
  type,
  unmount,
} from "__tests__/apps/dbviewer/harness";
import { VIEW_READ_ONLY_TEXT } from "apps/dbviewer/database";
import {
  ADD_ROW_LABEL,
  DELETE_ROW_LABEL,
  EXPORT_LABEL,
  MODIFIED_TEXT,
  RUN_LABEL,
  SAVE_AS_LABEL,
  SAVE_LABEL,
  SCHEMA_LABEL,
  SQL_LABEL,
  UPLOAD_LABEL,
} from "apps/dbviewer/RawViewer";
import { RAW_VIEWER_BUTTON } from "apps/dbviewer/SearchPage";
import { WITHOUT_FOLDER_LABEL } from "apps/dbviewer/StartPage";
import { UPLOAD_TITLE } from "apps/dbviewer/UploadSheet";
import { savedText } from "apps/dbviewer/useSources";


const openRaw = async (): Promise<void> => {
  await mountWithPeople();
  await click(queryAll(".recent-card")[0]);
  await settle(12);
  await click(buttonByText(RAW_VIEWER_BUTTON));
};

const treeItem = (name: string): HTMLElement => {
  const found = queryAll(".tree-item").find(
    (item) => item.firstChild?.textContent === name
  );

  if (!found) throw new Error(`No table "${name}" in the tree`);

  return found;
};

const cells = (): string[][] =>
  queryAll(".grid-wrap .grid tbody tr").map((row) =>
    [...row.querySelectorAll("td")].map((cell) => cell.textContent ?? "")
  );

const headerButton = (name: string): HTMLElement => {
  const found = queryAll(".grid-wrap .grid th button").find((button) =>
    button.textContent?.startsWith(name)
  );

  if (!found) throw new Error(`No column "${name}"`);

  return found;
};

const cell = (row: number, column: number): HTMLElement =>
  queryAll(".grid-wrap .grid tbody tr")[row].querySelectorAll("td")[column];

const status = (): string => query(".status")?.textContent ?? "";
const foot = (): string => query(".grid-foot")?.textContent ?? "";

describe("the raw viewer", () => {
  afterEach(unmount);

  it("lists the sources with their tables and views, and shows a table with its columns' types", async () => {
    await openRaw();

    expect(
      queryAll(".tree-item").map((item) => item.textContent)
    ).toStrictEqual(["notes25", "pairs2", "people3", "adultsview"]);
    expect(query(".toolbar h1")?.textContent).toBe(`notes · ${PEOPLE_FILE}`);

    await click(treeItem("people"));

    expect(
      queryAll(".grid-wrap .type-badge").map((badge) => badge.textContent)
    ).toStrictEqual(["INTEGER · PK", "TEXT", "TEXT"]);
    expect(cells()).toStrictEqual([
      ["1", "Ada", "maths and engines"],
      ["2", "Brian", "rowing"],
      ["3", "Chloé", "crème brûlée"],
    ]);
  });

  it("sorts by a column and filters the rows by text or by a WHERE clause", async () => {
    await openRaw();
    await click(treeItem("people"));
    await click(headerButton("name"));
    await click(headerButton("name"));

    expect(cells().map((row) => row[1])).toStrictEqual([
      "Chloé",
      "Brian",
      "Ada",
    ]);

    await type(field("Filter rows"), "ad");

    expect(cells().map((row) => row[1])).toStrictEqual(["Ada"]);

    await type(field("Filter rows"), "where id > 1");

    expect(cells()).toHaveLength(2);
    expect(foot()).toContain("rows 1–2 of 2 (filtered from 3)");
  });

  it("edits a cell in place, marks the source modified, and saves it with the version before kept beside", async () => {
    await openRaw();
    await click(treeItem("people"));

    const before = new Uint8Array(
      fake().folderFiles.get(PEOPLE_FILE)?.bytes ?? []
    );

    await doubleClick(cell(0, 1));
    await type(field("name, editing"), "Ada L.");
    await pressKey("Enter", field("name, editing"));

    expect(cells()[0][1]).toBe("Ada L.");
    expect(status()).toContain(MODIFIED_TEXT);

    await click(buttonByText(SAVE_LABEL));
    await settle(12);

    expect(fake().folderFiles.get(`${PEOPLE_FILE}.bak`)?.bytes).toStrictEqual(
      before
    );
    expect(fake().folderFiles.get(PEOPLE_FILE)?.bytes).not.toStrictEqual(
      before
    );
    expect(status()).toContain(savedText(PEOPLE_FILE));
  });

  it("adds and deletes rows", async () => {
    await openRaw();
    await click(treeItem("people"));
    await click(buttonByText(ADD_ROW_LABEL));

    expect(foot()).toContain("rows 1–4 of 4");
    expect(treeItem("people").textContent).toBe("people4");

    await click(buttonByText(DELETE_ROW_LABEL));

    expect(
      fake().requests.some(({ method }) => method === "dialog.confirm")
    ).toBe(true);
    expect(foot()).toContain("rows 1–3 of 3");
  });

  it("runs statements in the console and tells what they did", async () => {
    await openRaw();
    await click(treeItem("people"));
    await click(buttonByText(SQL_LABEL));

    const area = query("#sql") as HTMLTextAreaElement;

    await type(
      area,
      "UPDATE people SET note = 'x' WHERE id = 1; SELECT name FROM people WHERE id = 1"
    );
    await click(buttonByText(RUN_LABEL));

    expect(text()).toContain("1 row changed · 1 row returned in");
    expect(query(".console-out")?.textContent).toContain("Ada");
    expect(cells()[0][2]).toBe("x");

    await type(area, "SELEC 1");
    await click(buttonByText(RUN_LABEL));

    expect(query(".console-row .alert")?.textContent).toContain("syntax error");
  });

  it("shows the schema, and puts a statement in the console to edit", async () => {
    await openRaw();
    await click(buttonByText(SCHEMA_LABEL));

    expect(
      queryAll(".schema pre").map((entry) => entry.textContent)
    ).toStrictEqual(
      expect.arrayContaining([expect.stringContaining("CREATE TABLE people")])
    );

    await click(queryAll(".schema-entry button")[0]);

    expect((query("#sql") as HTMLTextAreaElement).value).toContain("CREATE");
  });

  it("arrives from a result at its row, highlighted, and keeps a view read-only", async () => {
    await mountWithPeople();
    await click(queryAll(".recent-card")[0]);
    await settle(12);
    await type(searchField(), "brian");
    await click(query(".result-title") as HTMLElement);

    expect(query(".toolbar h1")?.textContent).toBe(`people · ${PEOPLE_FILE}`);
    expect(query("tr.highlight")?.textContent).toContain("Brian");

    await click(treeItem("adults"));

    expect(text()).toContain(VIEW_READ_ONLY_TEXT);
    expect((buttonByText(ADD_ROW_LABEL) as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(cells().map((row) => row[0])).toStrictEqual(["Brian", "Chloé"]);
  });

  it("saves a copy under a free name in the folder, recorded as a source of its own, still searched", async () => {
    await openRaw();
    await click(buttonByText(SAVE_AS_LABEL));
    await settle(12);

    expect(fake().folderFiles.has("people (2).sqlite")).toBe(true);
    expect(
      folderRecord()
        .sources.map(({ file }) => file)
        .sort()
    ).toStrictEqual(["people (2).sqlite", PEOPLE_FILE]);
    expect(status()).toContain(savedText("people (2).sqlite"));
    expect(query(".tree-source")?.textContent).toContain("people (2).sqlite");

    await click(buttonByText("Search"));
    await type(searchField(), "ada");

    expect(queryAll(".result")).toHaveLength(1);
  });

  it("exports a copy to Downloads, and opens the upload sheet", async () => {
    await openRaw();
    await click(buttonByText(EXPORT_LABEL));
    await settle();

    expect(fake().downloads[0]).toMatchObject({
      name: PEOPLE_FILE,
      type: "application/vnd.sqlite3",
    });

    await click(buttonByText(UPLOAD_LABEL));

    expect(query('[role="dialog"]')?.textContent).toContain(UPLOAD_TITLE);
  });

  it("saves a file of this computer through the OS's dialog when there is no folder", async () => {
    await mountInOs({ "files.folder": true });
    await click(buttonByText(WITHOUT_FOLDER_LABEL));
    await chooseFile(
      field("Database file of this computer"),
      "list.csv",
      "a,b\n1,2\n"
    );
    await click(buttonByText(RAW_VIEWER_BUTTON));
    await doubleClick(cell(0, 0));
    await type(field("a, editing"), "9");
    await pressKey("Enter", field("a, editing"));
    await click(buttonByText(SAVE_LABEL));
    await settle(12);

    expect(
      fake().requests.find(({ method }) => method === "pick.save")?.params
    ).toMatchObject({
      name: "list.csv",
      type: "text/csv",
    });
    expect(status()).toContain(savedText("list.csv"));
    expect(fake().textOf(fake().files.keys().next().value as string)).toBe(
      "a,b\n9,2\n"
    );
  });
});
