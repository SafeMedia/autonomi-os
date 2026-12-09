import { readFileSync } from "fs";
import { join } from "path";
import {
  FOLDER,
  installFakeOs,
  osError,
} from "__tests__/apps/automusic/fakeOs";
import {
  button,
  buttonByText,
  CATALOG,
  click,
  fake,
  FREE_MUSIC,
  FREE_MUSIC_ADDRESS,
  freeMusic,
  mount,
  mountInOs,
  mountWithCatalog,
  query,
  queryAll,
  scene,
  text,
  unmount,
} from "__tests__/apps/automusic/harness";
import { OPEN_CATALOG_LABEL } from "apps/automusic/App";
import {
  CANCEL_LABEL,
  CATALOGS_TITLE,
  countsText,
  editingText,
  ON_SHOW_TEXT,
  OPENED_FILE_TEXT,
  REMOVE_LABEL,
  removedText,
  removeQuestion,
  SHOW_HIDDEN_LABEL,
  WITH_OS_TEXT,
} from "apps/automusic/CatalogsSection";
import { CATALOGS_LABEL } from "apps/automusic/OpenCatalog";
import { APP_VERSION, SETTINGS_TITLE } from "apps/automusic/SettingsPage";
import { FOLDER_CATALOG_KEY } from "apps/automusic/useCatalog";
import { nowUsingText } from "apps/automusic/useLoadCatalog";


const TRIP_ID = "t-rrrrrrrrrrrr";
const TRIP_NAME = "Trip.json";
const OWN_NAME = "AutoMusic.json";
const TRIP = JSON.stringify({
  playlists: [{ id: "p-rrrrrrrrrrrr", title: "Road", tracks: [TRIP_ID] }],
  title: "Road trip",
  tracks: [
    {
      album: "Road Album",
      artist: "Driver",
      id: TRIP_ID,
      source: { address: "7".repeat(64) },
      title: "Road song",
    },
  ],
  version: 1,
});
const ROAD_ALBUM_LABEL = "Road Album, Album · Driver";
const CATALOG_NAMES = new Set([
  OWN_NAME,
  TRIP_NAME,
  FREE_MUSIC,
  "notes.json",
  "Shared.json",
]);
// eslint-disable-next-line unicorn/prefer-module
const MANIFEST = join(__dirname, "../../../packs/automusic/manifest.json");

const requested = (method: string): unknown[] =>
  fake()
    .requests.filter((request) => request.method === method)
    .map(({ params }) => params);

const catalogRows = (): string[] =>
  queryAll(".settings .setting .label")
    .map((label) => label.textContent ?? "")
    .filter((label) => CATALOG_NAMES.has(label));

const helpOf = (label: string): string | undefined =>
  queryAll(".settings .setting")
    .find((row) => row.querySelector(".label")?.textContent === label)
    ?.querySelector(".help")?.textContent ?? undefined;

const questionButton = (label: string): HTMLElement => {
  const found = [
    ...(query('[role="group"][aria-label^="Remove "]')?.querySelectorAll(
      "button"
    ) ?? []),
  ].find((candidate) => candidate.textContent === label);

  if (!found) throw new Error(`No button "${label}" in the question`);

  return found;
};

const rowButtons = (label: string): string[] =>
  [
    ...(queryAll(".settings .setting")
      .find((row) => row.querySelector(".label")?.textContent === label)
      ?.querySelectorAll("button") ?? []),
  ].map((one) => one.textContent ?? "");

const buttonsStarting = (start: string): string[] =>
  queryAll("button")
    .map((candidate) => candidate.getAttribute("aria-label") ?? "")
    .filter((label) => label.startsWith(start));

const inFolderOf = (handle: string): string | undefined =>
  fake().files.get(handle)?.inFolder;

const openCatalogs = async (): Promise<void> => {
  await mountWithCatalog(CATALOG, [freeMusic()]);
  fake().addFolderFile(TRIP_NAME, TRIP);
  fake().addFolderFile(`${TRIP_NAME}.bak`, TRIP);
  fake().addFolderFile("notes.json", JSON.stringify({ notes: true }));
  fake().addFolderFile("other.mp3", "not a catalog");
  await click(button("Settings"));
};

describe("the catalogs in Settings", () => {
  afterEach(unmount);

  it("lists the catalog on show, the folder's other catalogs and the OS's default catalogs, in that order, each with what can be done with it", async () => {
    await openCatalogs();

    expect(text()).toContain(CATALOGS_TITLE);
    expect(catalogRows()).toStrictEqual([OWN_NAME, TRIP_NAME, FREE_MUSIC]);
    expect([
      helpOf(OWN_NAME),
      helpOf(TRIP_NAME),
      helpOf(FREE_MUSIC),
    ]).toStrictEqual([
      `${ON_SHOW_TEXT} · Test music · ${countsText({ albums: 2, playlists: 1, songs: 3 })} · ${FOLDER}/${OWN_NAME}`,
      `Road trip · ${countsText({ albums: 1, playlists: 1, songs: 1 })} · ${FOLDER}/${TRIP_NAME}`,
      `${countsText({ albums: 2, playlists: 1, songs: 3 })} · ${WITH_OS_TEXT}`,
    ]);
    expect(() => [
      button(`Edit ${OWN_NAME}`),
      button(`Open ${TRIP_NAME}`),
      button(`Edit ${TRIP_NAME}`),
      button(`Remove ${TRIP_NAME}`),
      button(`Hide ${FREE_MUSIC}`),
    ]).not.toThrow();
    expect([
      buttonsStarting("Open "),
      buttonsStarting("Remove "),
      buttonsStarting("Edit "),
    ]).toStrictEqual([
      [`Open ${TRIP_NAME}`],
      [`Remove ${TRIP_NAME}`],
      [`Edit ${OWN_NAME}`, `Edit ${TRIP_NAME}`],
    ]);
  });

  it("hands the catalog on show to the Catalog Crafter by the handle it is read through", async () => {
    await openCatalogs();
    await click(button(`Edit ${OWN_NAME}`));

    const [handle] = fake().edited;

    expect(fake().edited).toHaveLength(1);
    expect(inFolderOf(handle)).toBe(OWN_NAME);
    expect(requested("fs.read")).toContainEqual({ handle });
    expect(requested("catalogs.edit")).toStrictEqual([{ handle }]);
    expect(text()).toContain(editingText(OWN_NAME, true));
  });

  it("hands a catalog of the folder to the Catalog Crafter by the handle the folder gives for it", async () => {
    await openCatalogs();
    await click(button(`Edit ${TRIP_NAME}`));

    const [handle] = fake().edited;

    expect(requested("folder.fileHandle")).toContainEqual({ path: TRIP_NAME });
    expect(inFolderOf(handle)).toBe(TRIP_NAME);
    expect(text()).toContain(editingText(TRIP_NAME, false));
  });

  it("asks before it removes a catalog of the folder, and Cancel keeps the file", async () => {
    await openCatalogs();
    await click(button(`Remove ${TRIP_NAME}`));

    expect(helpOf(TRIP_NAME)).toBe(removeQuestion(TRIP_NAME, FOLDER));
    expect(() => button(`Open ${TRIP_NAME}`)).toThrow(/No button/);

    await click(questionButton(CANCEL_LABEL));

    expect([
      fake().folderFiles.has(TRIP_NAME),
      requested("folder.delete"),
      helpOf(TRIP_NAME)?.includes("Remove"),
    ]).toStrictEqual([true, [], false]);
    expect(button(`Open ${TRIP_NAME}`)).toBeDefined();
  });

  it("removes a catalog of the folder: its file deleted, said, the folder listed again, the copy beside it kept", async () => {
    await openCatalogs();
    await click(button(`Remove ${TRIP_NAME}`));
    await click(questionButton(REMOVE_LABEL));

    expect(requested("folder.delete")).toStrictEqual([{ path: TRIP_NAME }]);
    expect([
      fake().folderFiles.has(TRIP_NAME),
      fake().folderFiles.has(`${TRIP_NAME}.bak`),
      fake().folderFiles.has(OWN_NAME),
    ]).toStrictEqual([false, true, true]);
    expect(text()).toContain(removedText(TRIP_NAME));
    expect(catalogRows()).toStrictEqual([OWN_NAME, FREE_MUSIC]);
  });

  it("opens a catalog of the folder as the one on show, the one before among the others, chosen there for the next launches", async () => {
    await openCatalogs();
    await click(button(`Open ${TRIP_NAME}`));

    expect(text()).toContain(nowUsingText(TRIP_NAME));
    expect([catalogRows(), helpOf(TRIP_NAME)]).toStrictEqual([
      [TRIP_NAME, OWN_NAME, FREE_MUSIC],
      `${ON_SHOW_TEXT} · Road trip · ${countsText({ albums: 1, playlists: 1, songs: 1 })} · ${FOLDER}/${TRIP_NAME}`,
    ]);
    expect(() => [
      button(`Edit ${TRIP_NAME}`),
      button(`Open ${OWN_NAME}`),
      button(`Remove ${OWN_NAME}`),
      button(ROAD_ALBUM_LABEL),
    ]).not.toThrow();
    expect(() => button(`Open ${TRIP_NAME}`)).toThrow(/No button/);
    expect(localStorage.getItem(FOLDER_CATALOG_KEY)).toBe(
      JSON.stringify({ folder: FOLDER, path: TRIP_NAME })
    );
  });

  it("says a catalog opened as a file, not of the folder, is one, and hands that file to the crafter", async () => {
    scene.fake = installFakeOs();
    scene.fake.grants = { "files.folder": true };
    scene.fake.grantFolder();
    scene.fake.addFolderFile(OWN_NAME, CATALOG);

    const launched = scene.fake.addFile("Shared.json", TRIP);

    scene.fake.emit("launch", { file: launched });
    await mount();
    await click(button("Settings"));

    expect(catalogRows()).toStrictEqual(["Shared.json", OWN_NAME]);
    expect(helpOf("Shared.json")).toBe(
      `${ON_SHOW_TEXT} · Road trip · ${countsText({ albums: 1, playlists: 1, songs: 1 })} · ${OPENED_FILE_TEXT}`
    );
    expect(button(`Open ${OWN_NAME}`)).toBeDefined();

    await click(button("Edit Shared.json"));

    expect(fake().edited).toStrictEqual([launched.handle]);
  });

  it("shows no Edit in an OS before catalogs.edit, Open and Remove still there", async () => {
    await mountWithCatalog(CATALOG, [freeMusic()]);
    fake().addFolderFile(TRIP_NAME, TRIP);
    fake().dropEdit();
    await click(button("Settings"));

    expect(catalogRows()).toStrictEqual([OWN_NAME, TRIP_NAME, FREE_MUSIC]);
    expect(buttonsStarting("Edit ")).toStrictEqual([]);
    expect(() => [
      button(`Open ${TRIP_NAME}`),
      button(`Remove ${TRIP_NAME}`),
      button(`Hide ${FREE_MUSIC}`),
    ]).not.toThrow();
    expect(requested("catalogs.edit")).toStrictEqual([]);
  });

  it("is reached from Open a catalog…, as Catalogs in Settings", async () => {
    await mountInOs({}, [freeMusic()]);
    await click(buttonByText(OPEN_CATALOG_LABEL));
    await click(buttonByText(CATALOGS_LABEL));

    expect([
      text().includes(SETTINGS_TITLE),
      text().includes(CATALOGS_TITLE),
    ]).toStrictEqual([true, true]);
    expect(button(`Hide ${FREE_MUSIC}`)).toBeDefined();
  });

  it("gives a default catalog on Autonomi Share before Hide: the OS's Share window for a link that opens it, named by its title", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(false, FREE_MUSIC_ADDRESS)]);
    await click(button("Settings"));

    expect(rowButtons(FREE_MUSIC)).toStrictEqual(["Share", "Hide"]);

    await click(button(`Share ${FREE_MUSIC}`));

    expect(fake().share.open.mock.calls).toStrictEqual([
      [{ playlist: FREE_MUSIC_ADDRESS, title: FREE_MUSIC }],
    ]);
    expect([
      fake().copied,
      fake().autonomi.upload.mock.calls.length,
      fake().autonomi.download.mock.calls.length,
      requested("catalogs.hide"),
      fake().defaultCatalogs[0].hidden,
    ]).toStrictEqual([[], 0, 0, [], false]);
  });

  it("gives no Share to a default catalog the OS gives no address on Autonomi, as an OS before them", async () => {
    await mountWithCatalog(CATALOG, [freeMusic()]);
    await click(button("Settings"));

    expect([rowButtons(FREE_MUSIC), buttonsStarting("Share ")]).toStrictEqual([
      ["Hide"],
      [],
    ]);
  });

  it("gives a hidden default catalog Show alone, and Share again once it is shown", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(true, FREE_MUSIC_ADDRESS)]);
    await click(button("Settings"));
    await click(buttonByText(SHOW_HIDDEN_LABEL));

    expect([rowButtons(FREE_MUSIC), buttonsStarting("Share ")]).toStrictEqual([
      ["Show"],
      [],
    ]);

    await click(button(`Show ${FREE_MUSIC}`));

    expect(rowButtons(FREE_MUSIC)).toStrictEqual(["Share", "Hide"]);
  });

  it("gives no Share to a default catalog on an OS before share links", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(false, FREE_MUSIC_ADDRESS)]);
    fake().dropShare();
    await click(button("Settings"));

    expect([rowButtons(FREE_MUSIC), buttonsStarting("Share ")]).toStrictEqual([
      ["Hide"],
      [],
    ]);
  });

  it("says in the section why the OS did not show its Share window for a default catalog", async () => {
    await mountWithCatalog(CATALOG, [freeMusic(false, FREE_MUSIC_ADDRESS)]);
    fake().share.open.mockRejectedValueOnce(
      osError("denied", "Share needs a click")
    );
    await click(button("Settings"));
    await click(button(`Share ${FREE_MUSIC}`));

    expect(
      queryAll('[role="alert"]').map(({ textContent }) => textContent)
    ).toStrictEqual(["The link could not be shared: Share needs a click."]);
  });

  it("is version 1.0.6 (songs uploaded together for one price, and saved by the OS, where it does so, 2026-12-09), as the pack's manifest says", () => {
    const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
      version: string;
    };

    expect([manifest.version, APP_VERSION]).toStrictEqual(["1.0.6", "1.0.6"]);
  });
});
