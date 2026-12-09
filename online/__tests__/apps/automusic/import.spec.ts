/* eslint-disable no-bitwise */
import {
  ADDRESS_1,
  button,
  buttonByText,
  CATALOG,
  chooseFiles,
  click,
  fake,
  field,
  FIRST_ID,
  menuItem,
  MIX_ID,
  mountInOs,
  mountWithCatalog,
  OTHER_ID,
  query,
  queryAll,
  SECOND_ID,
  text,
  type,
  unmount,
} from "__tests__/apps/automusic/harness";
import { addedFromText, addedText } from "apps/automusic/App";
import { MAX_CATALOG_BYTES, parseCatalog } from "apps/automusic/catalog";
import { getFormattedSize } from "apps/automusic/format";
import {
  ADD_LABEL,
  ADD_TO_FOLDER_LABEL,
  addCatalogLabel,
  ADDED_AT_ADDRESS_TEXT,
  ADDRESS_TAB,
  allListedText,
  CATALOG_ADDRESS_LABEL,
  CATALOG_FILE_FIELD_LABEL,
  CATALOG_IN_OS_LABEL,
  CATALOG_TAB,
  CHECK_LABEL,
  CHOOSE_IN_OS_LABEL,
  FILES_TAB,
  IN_LIBRARY_TEXT,
  LOAD_CATALOG_LABEL,
  SELECT_ALL_NEW_LABEL,
  skippedSongsText,
  UPLOAD_ALL_NOTE,
  UPLOAD_LABEL,
  uploadAllLabel,
} from "apps/automusic/ImportSheet";
import { type FileUploaded, type Os } from "apps/automusic/os";
import {
  notACatalogText,
  tooLargeCatalogText,
} from "apps/automusic/useLoadCatalog";
import { CANCELLED_TEXT } from "apps/automusic/useUpload";


const id3 = (frames: Record<string, string>): Uint8Array => {
  const encoder = new TextEncoder();
  const body = Object.entries(frames).flatMap(([id, value]) => {
    const content = [0, ...encoder.encode(value)];

    return [
      ...encoder.encode(id),
      (content.length >>> 24) & 0xff,
      (content.length >>> 16) & 0xff,
      (content.length >>> 8) & 0xff,
      content.length & 0xff,
      0,
      0,
      ...content,
    ];
  });
  const size = body.length;

  return new Uint8Array([
    0x49,
    0x44,
    0x33,
    3,
    0,
    0,
    (size >>> 21) & 0x7f,
    (size >>> 14) & 0x7f,
    (size >>> 7) & 0x7f,
    size & 0x7f,
    ...body,
    0xff,
    0xfb,
    0x90,
    0,
    0,
    0,
    0,
    0,
  ]);
};

const TAGGED = id3({
  TALB: "Tagged album",
  TIT2: "Tagged title",
  TPE1: "Tag artist",
});
const ADDRESS_3 = "3".repeat(64);
const ADDRESS_4 = "4".repeat(64);
const ADDRESS_5 = "5".repeat(64);
const ADDRESS_6 = "6".repeat(64);
const LASTING = "7".repeat(64);
const LED_TO = "8".repeat(64);
const FRIEND_TITLE = "A friend's music";
const FRIEND = JSON.stringify({
  albums: [
    { artist: "Friend", id: "a-friend", title: "Shared album", year: 2025 },
  ],
  playlists: [
    {
      id: "p-friend",
      title: "Friend's mix",
      tracks: ["t-new1", "t-dup", "t-new2"],
    },
  ],
  title: FRIEND_TITLE,
  tracks: [
    {
      album: "Shared album",
      artist: "Friend",
      id: "t-new1",
      source: { address: ADDRESS_5 },
      title: "New one",
    },
    {
      album: "Album One",
      artist: "Band A",
      id: "t-dup",
      source: { address: ADDRESS_1 },
      title: "First song, as the friend lists it",
    },
    {
      album: "Shared album",
      artist: "Friend",
      id: "t-new2",
      source: { address: ADDRESS_6 },
      title: "New two",
    },
  ],
  version: 1,
});
const FRIEND_SUMMARY = `${FRIEND_TITLE}: 3 songs on 2 albums, 1 playlist.`;
const NOT_A_CATALOG = JSON.stringify({
  tracks: [{ title: "No source" }],
  version: 1,
});

type Written = {
  albums: { id: string; title: string }[];
  playlists: { id: string; title: string; tracks: string[] }[];
  tracks: { id: string; source: Record<string, string>; title: string }[];
};

const written = (): Written =>
  JSON.parse(fake().folderText("AutoMusic.json")) as Written;

type UploadFiles = NonNullable<Os["autonomi"]["uploadFiles"]>;

const giveUploadFiles = (
  files: FileUploaded[]
): jest.Mock<ReturnType<UploadFiles>, Parameters<UploadFiles>> => {
  const uploadFiles = jest.fn<ReturnType<UploadFiles>, Parameters<UploadFiles>>(
    () => Promise.resolve({ files })
  );

  fake().autonomi.uploadFiles = uploadFiles;

  return uploadFiles;
};

const songOfComputer = (name: string): File =>
  new File([new Uint8Array(TAGGED)], name, { type: "audio/mpeg" });

const openImport = async (): Promise<void> => {
  await click(button("Your Library"));
  await click(buttonByText("Add music"));
};

const openCatalogTab = async (): Promise<void> => {
  await openImport();
  await click(buttonByText(CATALOG_TAB));
};

const onTheNetwork = (catalogText: string): void => {
  const bytes = new TextEncoder().encode(catalogText);

  fake().autonomi.head.mockResolvedValue({
    contentType: "application/json",
    size: bytes.length,
  });
  fake().autonomi.download.mockResolvedValue({
    bytes: new Uint8Array(bytes).buffer,
    contentType: "application/json",
    size: bytes.length,
  });
};

const fileOf = (catalogText: string, name: string): File =>
  new File([catalogText], name, { type: "application/json" });

const footButtons = (): string[] =>
  queryAll(".sheet-foot button").map((one) => one.textContent ?? "");

const problemOf = (catalogText: string): string => {
  const parsed = parseCatalog(catalogText);

  if (!("problem" in parsed)) throw new Error("No problem found");

  return parsed.problem;
};

describe("adding music", () => {
  afterEach(unmount);

  it("adds the folder's new songs, their tags read, and says so with Undo", async () => {
    await mountWithCatalog();
    fake().addFolderFile("songs/one.mp3", TAGGED);
    fake().addFolderFile("other.mp3", TAGGED);
    await openImport();

    expect(text()).toContain(IN_LIBRARY_TEXT);

    await click(buttonByText(SELECT_ALL_NEW_LABEL));
    await click(buttonByText("Add 1 song"));

    expect(query('[role="dialog"]')).toBeUndefined();
    expect(text()).toContain(addedText(1));

    const added = written().tracks.find(
      ({ title }) => title === "Tagged title"
    );

    expect(added?.source).toStrictEqual({
      path: "/Users/Public/Music/songs/one.mp3",
    });
    expect(text()).toContain("Tagged album");
  });

  it("adds a song by its Autonomi address, once the OS has said its type and size", async () => {
    await mountWithCatalog();
    fake().autonomi.head.mockResolvedValue({
      contentType: "audio/mpeg",
      size: 1234,
    });
    await openImport();
    await click(buttonByText(ADDRESS_TAB));
    await type(field("Autonomi address"), ADDRESS_3);
    await click(buttonByText(CHECK_LABEL));

    expect(text()).toContain(`An MP3 sound file, ${getFormattedSize(1234)}.`);

    await type(field("Title"), "Net song");
    await click(buttonByText(ADD_LABEL));

    expect(query('[role="dialog"]')).toBeUndefined();
    expect(
      written().tracks.find(({ title }) => title === "Net song")?.source
    ).toStrictEqual({
      address: ADDRESS_3,
    });
  });

  it("uploads a file of this OS through the OS and adds it at its address", async () => {
    await mountWithCatalog();
    fake().picks = [fake().addFile("new.mp3", TAGGED)];
    fake().autonomi.upload.mockResolvedValue({
      address: ADDRESS_4,
      size: TAGGED.length,
    });
    await openImport();
    await click(buttonByText(FILES_TAB));
    await click(buttonByText(CHOOSE_IN_OS_LABEL));

    expect(queryAll(".file-row")).toHaveLength(1);

    await click(buttonByText(UPLOAD_LABEL));

    const added = written().tracks.find(
      ({ source }) => source.address === ADDRESS_4
    );

    expect(added?.title).toBe("Tagged title");
    expect(fake().acked).toHaveLength(1);
    expect(
      localStorage.getItem("automusic:pendingUploads") ?? "{}"
    ).not.toContain(ADDRESS_4);
  });

  it("uploads songs chosen together for one price where the OS uploads several files at once, each added at its address: a file of this computer as it is, one of the OS by its handle", async () => {
    await mountWithCatalog();

    const uploadFiles = giveUploadFiles([
      { address: ADDRESS_4, size: TAGGED.length },
      { address: ADDRESS_6, size: TAGGED.length },
    ]);
    const picked = fake().addFile("new.mp3", TAGGED);

    fake().picks = [picked];
    await openImport();
    await click(buttonByText(FILES_TAB));
    await chooseFiles(field("Song files of this computer"), [
      songOfComputer("mine.mp3"),
    ]);
    await click(buttonByText(CHOOSE_IN_OS_LABEL));

    expect(text()).toContain(UPLOAD_ALL_NOTE);

    await click(buttonByText(uploadAllLabel(2)));

    const [[files]] = uploadFiles.mock.calls;

    expect(
      files.map(({ contentType, file, handle, name }) => ({
        contentType,
        file: file instanceof File,
        handle,
        name,
      }))
    ).toStrictEqual([
      {
        contentType: "audio/mpeg",
        file: true,
        handle: undefined,
        name: "mine.mp3",
      },
      {
        contentType: "audio/mpeg",
        file: false,
        handle: picked.handle,
        name: "new.mp3",
      },
    ]);
    expect([
      fake().autonomi.upload.mock.calls.length,
      written()
        .tracks.filter(({ source }) =>
          [ADDRESS_4, ADDRESS_6].includes(source.address)
        )
        .map(({ title }) => title),
    ]).toStrictEqual([0, ["Tagged title", "Tagged title"]]);
    expect(
      queryAll(".file-row").map((row) =>
        row.textContent?.includes(ADDED_AT_ADDRESS_TEXT)
      )
    ).toStrictEqual([true, true]);
    expect([
      fake().acked,
      localStorage.getItem("automusic:pendingUploads") ?? "{}",
    ]).toStrictEqual([files.map(({ requestId }) => requestId), "{}"]);
  });

  it("says each song was not uploaded when the price for all was cancelled, and adds none", async () => {
    await mountWithCatalog();

    const cancelled: FileUploaded = {
      failure: { code: "cancelled", message: "Cancelled. Nothing was paid." },
    };

    giveUploadFiles([cancelled, cancelled]);
    await openImport();
    await click(buttonByText(FILES_TAB));
    await chooseFiles(field("Song files of this computer"), [
      songOfComputer("one.mp3"),
      songOfComputer("two.mp3"),
    ]);
    await click(buttonByText(uploadAllLabel(2)));

    expect(
      queryAll(".file-row").map((row) =>
        row.textContent?.includes(CANCELLED_TEXT)
      )
    ).toStrictEqual([true, true]);
    expect(written().tracks).toHaveLength(3);
    expect(fake().acked).toHaveLength(2);
  });

  it("offers no Upload all on an OS before uploadFiles, nor for one song: each goes up on its own", async () => {
    await mountWithCatalog();
    await openImport();
    await click(buttonByText(FILES_TAB));
    await chooseFiles(field("Song files of this computer"), [
      songOfComputer("one.mp3"),
      songOfComputer("two.mp3"),
    ]);

    expect([
      text().includes(UPLOAD_ALL_NOTE),
      queryAll("button").filter(
        ({ textContent }) => textContent === UPLOAD_LABEL
      ).length,
    ]).toStrictEqual([false, 2]);

    unmount();
    await mountWithCatalog();
    giveUploadFiles([]);
    await openImport();
    await click(buttonByText(FILES_TAB));
    await chooseFiles(field("Song files of this computer"), [
      songOfComputer("one.mp3"),
    ]);

    expect(text()).not.toContain(UPLOAD_ALL_NOTE);
  });

  it("does not list a folder song twice when the OS's dialog picks one that is in the library", async () => {
    await mountWithCatalog();
    fake().addFolderFile("other.mp3", TAGGED);
    fake().picks = [fake().pickedInFolder("other.mp3")];
    await openImport();
    await click(buttonByText(FILES_TAB));
    await click(buttonByText(CHOOSE_IN_OS_LABEL));

    expect(queryAll(".file-row")).toHaveLength(1);
    expect(text()).toContain(IN_LIBRARY_TEXT);
    expect(
      queryAll("button").filter(
        (candidate) =>
          candidate.textContent === "Add" &&
          !(candidate as HTMLButtonElement).disabled
      )
    ).toHaveLength(0);
    expect(written().tracks).toHaveLength(3);
  });

  it("copies a file of this OS into the folder and adds it by its path", async () => {
    await mountWithCatalog();
    fake().picks = [fake().addFile("copy.mp3", TAGGED)];
    await openImport();
    await click(buttonByText(FILES_TAB));
    await click(buttonByText(CHOOSE_IN_OS_LABEL));
    await click(buttonByText(ADD_TO_FOLDER_LABEL));

    expect(fake().folderFiles.has("copy.mp3")).toBe(true);
    expect(
      written().tracks.find(
        ({ source }) => source.path === "/Users/Public/Music/copy.mp3"
      )?.title
    ).toBe("Tagged title");
    expect(menuItem).toBeDefined();
  });
});

describe("adding a catalog", () => {
  afterEach(unmount);

  it("reads a catalog by its lasting address, the file it leads to, and says first what it would add", async () => {
    await mountWithCatalog();
    fake().autonomi.pointer = {
      resolve: jest
        .fn<Promise<{ address: string }>, [string]>()
        .mockResolvedValue({ address: LED_TO }),
    };
    onTheNetwork(FRIEND);
    await openCatalogTab();
    await type(field(CATALOG_ADDRESS_LABEL), LASTING);
    await click(buttonByText(LOAD_CATALOG_LABEL));

    expect(fake().autonomi.pointer?.resolve).toHaveBeenCalledWith(LASTING);
    expect(fake().autonomi.head).toHaveBeenCalledWith(LED_TO);
    expect(fake().autonomi.download).toHaveBeenCalledWith(LED_TO, {
      maxBytes: MAX_CATALOG_BYTES,
    });
    expect([
      text().includes(FRIEND_SUMMARY),
      text().includes(skippedSongsText(1)),
    ]).toStrictEqual([true, true]);
    expect([written().tracks.length, footButtons()]).toStrictEqual([
      3,
      ["Close", addCatalogLabel(2, 1)],
    ]);
  });

  it("adds a catalog's new songs and playlist under their own ids, the listed song skipped and the playlist naming the entry listed", async () => {
    await mountWithCatalog();
    fake().picks = [fake().addFile("friend.json", FRIEND)];
    await openCatalogTab();
    await click(buttonByText(CATALOG_IN_OS_LABEL));
    await click(buttonByText(addCatalogLabel(2, 1)));

    const now = written();

    expect([
      query('[role="dialog"]'),
      text().includes(addedFromText(2, 1, FRIEND_TITLE)),
    ]).toStrictEqual([undefined, true]);
    expect(now.tracks.map(({ id, title }) => [id, title])).toStrictEqual([
      [FIRST_ID, "First song"],
      [SECOND_ID, "Second song"],
      [OTHER_ID, "Other song"],
      ["t-new1", "New one"],
      ["t-new2", "New two"],
    ]);
    expect(now.playlists.map(({ id, tracks }) => [id, tracks])).toStrictEqual([
      [MIX_ID, [FIRST_ID, OTHER_ID]],
      ["p-friend", ["t-new1", FIRST_ID, "t-new2"]],
    ]);
    expect(now.albums.map(({ id }) => id)).toStrictEqual(["a-friend"]);
    expect(button("Shared album, Album · Friend")).toBeDefined();
  });

  it("imports by the address itself when the OS has no lasting addresses", async () => {
    await mountWithCatalog();
    onTheNetwork(FRIEND);
    await openCatalogTab();
    await type(field(CATALOG_ADDRESS_LABEL), LASTING);
    await click(buttonByText(LOAD_CATALOG_LABEL));

    expect(fake().autonomi.pointer).toBeUndefined();
    expect(fake().autonomi.head).toHaveBeenCalledWith(LASTING);
    expect(fake().autonomi.download).toHaveBeenCalledWith(LASTING, {
      maxBytes: MAX_CATALOG_BYTES,
    });
    expect(text()).toContain(FRIEND_SUMMARY);
    expect(footButtons()).toStrictEqual(["Close", addCatalogLabel(2, 1)]);
  });

  it("reads a catalog file of this OS, chosen in its dialog", async () => {
    await mountWithCatalog();
    fake().picks = [fake().addFile("friend.json", FRIEND)];
    await openCatalogTab();
    await click(buttonByText(CATALOG_IN_OS_LABEL));

    expect(
      fake().requests.find(({ method }) => method === "pick.open")?.params
    ).toStrictEqual({ types: [".json"] });
    expect(text()).toContain(FRIEND_SUMMARY);
    expect(footButtons()).toStrictEqual(["Close", addCatalogLabel(2, 1)]);
  });

  it("imports a catalog file of this computer", async () => {
    await mountWithCatalog();
    await openCatalogTab();
    await chooseFiles(field(CATALOG_FILE_FIELD_LABEL), [
      fileOf(FRIEND, "friend.json"),
    ]);

    expect(text()).toContain(FRIEND_SUMMARY);

    await click(buttonByText(addCatalogLabel(2, 1)));

    expect(query('[role="dialog"]')).toBeUndefined();
    expect(text()).toContain(addedFromText(2, 1, FRIEND_TITLE));
    expect(written().tracks).toHaveLength(5);
  });

  it("says everything is in the catalog already, and writes nothing", async () => {
    await mountWithCatalog();
    fake().picks = [fake().addFile("same.json", CATALOG)];
    await openCatalogTab();
    await click(buttonByText(CATALOG_IN_OS_LABEL));

    expect(text()).toContain("Test music: 3 songs on 2 albums, 1 playlist.");
    expect(text()).toContain(skippedSongsText(3));
    expect(text()).toContain(allListedText("Test music"));
    expect(footButtons()).toStrictEqual(["Close"]);
    expect(
      fake().requests.filter(({ method }) => method === "folder.write")
    ).toHaveLength(0);
  });

  it("refuses a file that is no catalog, saying its first problem", async () => {
    await mountWithCatalog();
    await openCatalogTab();
    await chooseFiles(field(CATALOG_FILE_FIELD_LABEL), [
      fileOf(NOT_A_CATALOG, "notes.json"),
    ]);

    expect(text()).toContain(notACatalogText(problemOf(NOT_A_CATALOG)));
    expect(footButtons()).toStrictEqual(["Close"]);
  });

  it("refuses a catalog larger than one may be, saying its size, and downloads nothing", async () => {
    await mountWithCatalog();
    fake().autonomi.head.mockResolvedValue({
      contentType: "application/json",
      size: MAX_CATALOG_BYTES + 1,
    });
    await openCatalogTab();
    await type(field(CATALOG_ADDRESS_LABEL), ADDRESS_5);
    await click(buttonByText(LOAD_CATALOG_LABEL));

    expect(text()).toContain(tooLargeCatalogText(MAX_CATALOG_BYTES + 1));
    expect(fake().autonomi.download).not.toHaveBeenCalled();
  });

  it("says the OS's own sentence when the download fails", async () => {
    await mountWithCatalog();
    fake().autonomi.head.mockResolvedValue({
      contentType: "application/json",
      size: 100,
    });
    await openCatalogTab();
    await type(field(CATALOG_ADDRESS_LABEL), ADDRESS_5);
    await click(buttonByText(LOAD_CATALOG_LABEL));

    expect(text()).toContain("No network in tests.");
    expect(footButtons()).toStrictEqual(["Close"]);
  });

  it("names a file of the OS on its tab as Open a catalog… does", async () => {
    await mountInOs();
    await click(button("Settings"));
    await click(buttonByText("Add music"));
    await click(buttonByText(CATALOG_TAB));

    expect([
      buttonByText("A file of the OS…").textContent,
      text().includes(
        "one at an Autonomi address, a file of the OS, or a file of this computer."
      ),
    ]).toStrictEqual(["A file of the OS…", true]);
  });

  it("says no catalog is open on its tab, as the other tabs do", async () => {
    await mountInOs();
    await click(button("Settings"));
    await click(buttonByText("Add music"));
    await click(buttonByText(CATALOG_TAB));

    expect(text()).toContain(
      "No catalog is open: choose a folder or open a catalog first."
    );
    expect(field(CATALOG_ADDRESS_LABEL).placeholder).toBe("Autonomi Address");
  });
});
