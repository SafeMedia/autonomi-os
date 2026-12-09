import { readFileSync } from "fs";
import { join } from "path";
import { installFakeOs } from "__tests__/apps/dbviewer/fakeOs";
import {
  chipNames,
  fake,
  mount,
  mountInOs,
  scene,
  serveFile,
  settle,
  text,
  unmount,
} from "__tests__/apps/dbviewer/harness";
import { CHOOSE_FOLDER_TITLE, SAMPLE_ADDRESS } from "apps/dbviewer/StartPage";


const BYTES = Uint8Array.from(
  readFileSync(join(process.cwd(), "samples/dbviewer/animals.sqlite"))
);

const launchWith = async (event: Record<string, unknown>): Promise<void> => {
  scene.fake = installFakeOs();
  scene.fake.grants = { "files.folder": true };
  serveFile("application/vnd.sqlite3", BYTES);
  scene.fake.emit("launch", event);
  await mount();
  await settle(14);
};

describe("a link to a database", () => {
  afterEach(unmount);

  it("opens the database a launch's link names, named by its title, with no folder asked for first", async () => {
    await launchWith({
      link: { address: SAMPLE_ADDRESS, title: "Zoo animals: 2026/12" },
    });

    expect(fake().autonomi.download).toHaveBeenCalledWith(
      SAMPLE_ADDRESS,
      expect.objectContaining({ maxBytes: 1_000_000_000 })
    );
    expect(chipNames()).toStrictEqual(["Zoo animals 2026 12.sqlite"]);
    expect(text()).toContain("SQLite · 800 KB · 8 tables, 9885 rows");
    expect(text()).not.toContain(CHOOSE_FOLDER_TITLE);
  });

  it("opens the address an older OS gives among the launch's arguments", async () => {
    await launchWith({ arguments: [`autonomi://${SAMPLE_ADDRESS}`] });

    expect(fake().autonomi.download).toHaveBeenCalledWith(
      SAMPLE_ADDRESS,
      expect.anything()
    );
    expect(text()).toContain("SQLite · 800 KB · 8 tables, 9885 rows");
  });

  it("opens the database a later link names in the window open already", async () => {
    await mountInOs({ "files.folder": true }, true);
    serveFile("application/vnd.sqlite3", BYTES);

    expect(fake().autonomi.download).not.toHaveBeenCalled();

    fake().emit("link", { link: { address: SAMPLE_ADDRESS } });
    await settle(14);

    expect(fake().autonomi.download).toHaveBeenCalledWith(
      SAMPLE_ADDRESS,
      expect.anything()
    );
    expect(text()).toContain("SQLite · 800 KB · 8 tables, 9885 rows");
  });

  it("asks nothing of the network for a link that names no database, and starts as a launch without one", async () => {
    await launchWith({ link: { playlist: SAMPLE_ADDRESS } });

    expect(fake().autonomi.head).not.toHaveBeenCalled();
    expect(fake().autonomi.download).not.toHaveBeenCalled();
    expect(text()).toContain(CHOOSE_FOLDER_TITLE);
  });

  it("says why under the box when the database cannot be read", async () => {
    scene.fake = installFakeOs();
    scene.fake.grants = { "files.folder": true };
    scene.fake.emit("launch", { link: { address: SAMPLE_ADDRESS } });
    await mount();
    await settle(14);

    expect(fake().autonomi.head).toHaveBeenCalledWith(
      SAMPLE_ADDRESS,
      expect.anything()
    );
    expect(chipNames()).toStrictEqual([]);
    expect(text()).toContain("No network in tests");
  });
});
