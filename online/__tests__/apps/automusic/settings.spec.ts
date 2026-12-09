import {
  button,
  buttonByText,
  CATALOG,
  click,
  fake,
  field,
  mountWithCatalog,
  text,
  type,
  unmount,
} from "__tests__/apps/automusic/harness";
import { MAX_CATALOG_BYTES } from "apps/automusic/catalog";
import { loadQuestionText, nowUsingText } from "apps/automusic/SettingsPage";
import { loadedName } from "apps/automusic/share";
import { tooLargeCatalogText } from "apps/automusic/useLoadCatalog";


const ADDRESS_5 = "5".repeat(64);
const LOADED = JSON.stringify({
  title: "A friend's music",
  tracks: [
    {
      album: "Shared album",
      artist: "Friend",
      id: "t-ffffffffffff",
      source: { address: "6".repeat(64) },
      title: "Shared song",
    },
  ],
  version: 1,
});

const openSettings = async (): Promise<void> => {
  await click(button("Settings"));
};

describe("the library's settings", () => {
  afterEach(unmount);

  it("saves the catalog's title", async () => {
    await mountWithCatalog();
    await openSettings();

    expect(field("Title of the catalog").value).toBe("Test music");

    await type(field("Title of the catalog"), "Renamed music");
    await click(buttonByText("Save"));

    expect(text()).toContain("Title saved.");
    expect(fake().folderText("AutoMusic.json")).toContain("Renamed music");
  });

  it("makes a new, empty catalog in the folder and uses it", async () => {
    await mountWithCatalog();
    await openSettings();
    await type(field("Title of a new catalog"), "Road trip");
    await click(buttonByText("Create"));

    expect(fake().folderFiles.has("Road trip.json")).toBe(true);
    expect(text()).toContain(nowUsingText("Road trip.json"));
    expect(text()).toContain("Road trip.json · 0 songs");
  });

  it("loads a catalog from an Autonomi address, its size said first, and saves it in the folder", async () => {
    await mountWithCatalog();
    const bytes = new TextEncoder().encode(LOADED);

    fake().autonomi.head.mockResolvedValue({
      contentType: "application/json",
      size: bytes.length,
    });
    fake().autonomi.download.mockResolvedValue({
      bytes: new Uint8Array(bytes).buffer,
      contentType: "application/json",
      size: bytes.length,
    });
    await openSettings();
    await type(field("Address of a catalog"), ADDRESS_5);
    await click(buttonByText("Load"));

    expect(text()).toContain(
      loadQuestionText(loadedName(ADDRESS_5), bytes.length)
    );

    await click(buttonByText("Download"));
    await click(buttonByText("Save and use"));

    expect(fake().folderFiles.has(loadedName(ADDRESS_5))).toBe(true);
    expect(text()).toContain(nowUsingText(loadedName(ADDRESS_5)));
    expect(button("Shared album, Album · Friend")).toBeDefined();
    expect(field("Address of a catalog").value).toBe("");
  });

  it("refuses a file at an address that is larger than a catalog may be, saying its size", async () => {
    await mountWithCatalog();
    fake().autonomi.head.mockResolvedValue({
      contentType: "application/json",
      size: MAX_CATALOG_BYTES + 1,
    });
    await openSettings();
    await type(field("Address of a catalog"), ADDRESS_5);
    await click(buttonByText("Load"));

    expect(text()).toContain(tooLargeCatalogText(MAX_CATALOG_BYTES + 1));
    expect(fake().autonomi.download).not.toHaveBeenCalled();
  });

  it("exports a copy of the catalog under a free name", async () => {
    await mountWithCatalog();
    await openSettings();

    const before = fake().folderFiles.size;

    await click(buttonByText("Export"));

    expect(fake().folderFiles.size).toBe(before + 1);
    expect(text()).toContain("Saved a copy as");
    expect(CATALOG).toContain("Test music");
  });
});
