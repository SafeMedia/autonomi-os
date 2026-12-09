import {
  ADDRESS_1,
  ALBUM_ONE_LABEL,
  button,
  buttonByText,
  CATALOG,
  click,
  fake,
  menuItem,
  menuLabels,
  MIX_LABEL,
  mountWithCatalog,
  OTHER_ID,
  playedByOs,
  queryAll,
  text,
  unmount,
} from "__tests__/apps/automusic/harness";
import { shortAddress } from "apps/automusic/format";
import { shareStart, songShareTitle } from "apps/automusic/links";
import { type FileUploaded, type Os } from "apps/automusic/os";
import {
  cancelledFirstText,
  inFolderText,
  SHARE_PLAYLIST_TITLE,
  SHARE_TITLE,
  SHARED_HELP,
  SHARED_LINK_HELP,
  uploadedFirstText,
} from "apps/automusic/ShareSheet";


const ADDRESS_7 = "7".repeat(64);
const ADDRESS_8 = "8".repeat(64);
const ADDRESS_9 = "9".repeat(64);
const FOURTH_ID = "t-ffffffffffff";
const TWO_IN_FOLDER = JSON.stringify({
  ...(JSON.parse(CATALOG) as object),
  tracks: [
    ...(JSON.parse(CATALOG) as { tracks: unknown[] }).tracks,
    {
      album: "Album Two",
      artist: "Solo B",
      id: FOURTH_ID,
      source: { path: "/Users/Public/Music/fourth.mp3" },
      title: "Fourth song",
    },
  ],
});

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
const MP3 = new Uint8Array([
  0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);

type Written = {
  shared?: { address: string }[];
  tracks: { id: string; source: Record<string, string> }[];
};

const written = (): Written =>
  JSON.parse(fake().folderText("AutoMusic.json")) as Written;

const buttonsReading = (label: string): string[] =>
  queryAll("button")
    .map(({ textContent }) => textContent ?? "")
    .filter((reading) => reading === label);

const uploadedText = (): string => {
  const [file] = fake().autonomi.upload.mock.calls.at(-1) ?? [];

  return new TextDecoder().decode(
    new Uint8Array(file?.bytes ?? new ArrayBuffer(0))
  );
};

describe("sharing on Autonomi", () => {
  afterEach(unmount);

  it("shares the songs on Autonomi, keeps the share in the catalog, and copies the link on an OS before share links", async () => {
    await mountWithCatalog();
    fake().dropShare();
    fake().autonomi.upload.mockResolvedValue({ address: ADDRESS_7, size: 100 });
    await click(button("Settings"));
    await click(buttonByText("Share…"));

    expect(text()).toContain(SHARE_TITLE);
    expect(text()).toContain(
      "2 songs on Autonomi; 1 song is a file of this OS"
    );

    await click(buttonByText("Share"));

    expect(text()).toContain(ADDRESS_7);
    expect(written().shared?.[0]?.address).toBe(ADDRESS_7);

    await click(buttonByText("Copy link"));

    expect([
      fake().copied,
      buttonsReading("Share"),
      text().includes(SHARED_HELP),
    ]).toStrictEqual([[`autonomi://${ADDRESS_7}`], ["Share"], true]);
  });

  it("gives the catalog shared its link in the OS's Share window, named by its title, where the OS makes links", async () => {
    await mountWithCatalog();
    fake().autonomi.upload.mockResolvedValue({ address: ADDRESS_7, size: 100 });
    await click(button("Settings"));
    await click(buttonByText("Share…"));
    await click(buttonByText("Share"));

    expect([
      buttonsReading("Share").length,
      buttonsReading("Copy link").length,
      text().includes(SHARED_LINK_HELP),
    ]).toStrictEqual([1, 0, true]);

    await click(buttonByText("Share"));

    expect(fake().share.open.mock.calls).toStrictEqual([
      [{ playlist: ADDRESS_7, title: "Test music" }],
    ]);
    expect([
      fake().copied,
      fake().autonomi.upload.mock.calls.length,
    ]).toStrictEqual([[], 1]);
  });

  it("shares one playlist on its own: its songs on Autonomi, and the playlist", async () => {
    await mountWithCatalog();
    fake().autonomi.upload.mockResolvedValue({ address: ADDRESS_7, size: 100 });
    await click(button(MIX_LABEL));
    await click(button("More options for Mix"));
    await click(menuItem("Share this playlist…"));

    expect(text()).toContain(SHARE_PLAYLIST_TITLE);

    await click(buttonByText("Share"));

    const shared = JSON.parse(uploadedText()) as {
      playlists: { title: string; tracks: string[] }[];
      title: string;
      tracks: unknown[];
    };

    expect(shared.title).toBe("Mix");
    expect(shared.tracks).toHaveLength(1);
    expect(shared.playlists[0]).toMatchObject({
      title: "Mix",
      tracks: ["t-aaaaaaaaaaaa"],
    });
    expect(fake().acked).toHaveLength(1);
  });

  it("names the link of a playlist shared on its own by the playlist's title", async () => {
    await mountWithCatalog();
    fake().autonomi.upload.mockResolvedValue({ address: ADDRESS_7, size: 100 });
    await click(button(MIX_LABEL));
    await click(button("More options for Mix"));
    await click(menuItem("Share this playlist…"));
    await click(buttonByText("Share"));
    await click(buttonByText("Share"));

    expect(fake().share.open.mock.calls).toStrictEqual([
      [{ playlist: ADDRESS_7, title: "Mix" }],
    ]);
  });

  it("uploads the folder's songs first, and moves their entries to their addresses", async () => {
    await mountWithCatalog();
    fake().addFolderFile("other.mp3", MP3);
    fake().autonomi.upload.mockResolvedValue({
      address: ADDRESS_8,
      size: MP3.length,
    });
    await click(button("Settings"));
    await click(buttonByText("Share…"));
    await click(buttonByText("Upload them first"));

    expect(text()).toContain(uploadedFirstText(1, 1));
    expect(
      written().tracks.find(({ id }) => id === OTHER_ID)?.source
    ).toStrictEqual({
      address: ADDRESS_8,
    });
    expect(fake().autonomi.upload.mock.calls[0][0]).toMatchObject({
      name: "other.mp3",
    });
  });

  it("uploads the folder's songs together for one price where the OS uploads several files at once, and moves each entry to its address", async () => {
    await mountWithCatalog(
      TWO_IN_FOLDER,
      [],
      {},
      {
        "fourth.mp3": MP3,
        "other.mp3": MP3,
      }
    );

    const uploadFiles = giveUploadFiles([
      { address: ADDRESS_8, size: MP3.length },
      { address: ADDRESS_9, known: true, size: MP3.length },
    ]);

    await click(button("Settings"));
    await click(buttonByText("Share…"));

    expect(text()).toContain(inFolderText(2, true));

    await click(buttonByText("Upload them first"));

    const [[files]] = uploadFiles.mock.calls;

    expect(
      files.map(({ contentType, handle, name, requestId }) => ({
        contentType,
        handle: typeof handle,
        name,
        requestId: /^automusic-[\da-f]{16}$/.test(requestId),
      }))
    ).toStrictEqual([
      {
        contentType: "audio/mpeg",
        handle: "string",
        name: "other.mp3",
        requestId: true,
      },
      {
        contentType: "audio/mpeg",
        handle: "string",
        name: "fourth.mp3",
        requestId: true,
      },
    ]);
    expect([
      fake().autonomi.upload.mock.calls.length,
      text().includes(uploadedFirstText(2, 2)),
    ]).toStrictEqual([0, true]);
    expect(
      [OTHER_ID, FOURTH_ID].map(
        (id) => written().tracks.find((track) => track.id === id)?.source
      )
    ).toStrictEqual([{ address: ADDRESS_8 }, { address: ADDRESS_9 }]);
    expect([
      fake().acked,
      localStorage.getItem("automusic:pendingUploads") ?? "{}",
    ]).toStrictEqual([files.map(({ requestId }) => requestId), "{}"]);
  });

  it("says the price was cancelled when the songs went up together, and moves none of them", async () => {
    await mountWithCatalog(
      TWO_IN_FOLDER,
      [],
      {},
      {
        "fourth.mp3": MP3,
        "other.mp3": MP3,
      }
    );

    const cancelled: FileUploaded = {
      failure: { code: "cancelled", message: "Cancelled. Nothing was paid." },
    };

    giveUploadFiles([cancelled, cancelled]);
    await click(button("Settings"));
    await click(buttonByText("Share…"));
    await click(buttonByText("Upload them first"));

    expect(text()).toContain(cancelledFirstText(0, 2));
    expect(
      written().tracks.find(({ id }) => id === OTHER_ID)?.source
    ).toStrictEqual({ path: "/Users/Public/Music/other.mp3" });
    expect(fake().acked).toHaveLength(2);
  });

  it("says why a song was not uploaded when the others went up together, and moves only those", async () => {
    await mountWithCatalog(
      TWO_IN_FOLDER,
      [],
      {},
      {
        "fourth.mp3": MP3,
        "other.mp3": MP3,
      }
    );
    giveUploadFiles([
      { address: ADDRESS_8, size: MP3.length },
      {
        failure: {
          code: "failed",
          message: "Could not reach the Autonomi network.",
        },
      },
    ]);
    await click(button("Settings"));
    await click(buttonByText("Share…"));
    await click(buttonByText("Upload them first"));

    expect(text()).toContain(
      `${uploadedFirstText(1, 2)} Could not reach the Autonomi network.`
    );
    expect(
      [OTHER_ID, FOURTH_ID].map(
        (id) => written().tracks.find((track) => track.id === id)?.source
      )
    ).toStrictEqual([
      { address: ADDRESS_8 },
      { path: "/Users/Public/Music/fourth.mp3" },
    ]);
  });

  it("uploads the folder's songs one at a time on an OS before uploadFiles, the price asked for each", async () => {
    await mountWithCatalog(
      TWO_IN_FOLDER,
      [],
      {},
      {
        "fourth.mp3": MP3,
        "other.mp3": MP3,
      }
    );
    fake()
      .autonomi.upload.mockResolvedValueOnce({
        address: ADDRESS_8,
        size: MP3.length,
      })
      .mockResolvedValueOnce({ address: ADDRESS_9, size: MP3.length });
    await click(button("Settings"));
    await click(buttonByText("Share…"));

    expect(text()).toContain(inFolderText(2));

    await click(buttonByText("Upload them first"));

    expect(
      fake().autonomi.upload.mock.calls.map(([{ name }]) => name)
    ).toStrictEqual(["other.mp3", "fourth.mp3"]);
    expect(text()).toContain(uploadedFirstText(2, 2));
    expect(
      written().tracks.find(({ id }) => id === FOURTH_ID)?.source
    ).toStrictEqual({ address: ADDRESS_9 });
  });
});

describe("sharing a song", () => {
  afterEach(unmount);

  it("gives a song on Autonomi a Share in its menu: the OS's Share window for a link to it, named by its title and artist", async () => {
    await mountWithCatalog();
    await click(button(ALBUM_ONE_LABEL));
    await click(button("More options for First song"));

    expect(menuLabels()).toStrictEqual(
      expect.arrayContaining(["Share", "Copy Autonomi address"])
    );

    await click(menuItem("Share"));

    expect(fake().share.open.mock.calls).toStrictEqual([
      [{ address: ADDRESS_1, title: "First song – Band A" }],
    ]);
    expect(fake().copied).toStrictEqual([]);
  });

  it("shares the song playing from where it is, in whole seconds", async () => {
    await mountWithCatalog();

    const played = playedByOs();

    await click(button(ALBUM_ONE_LABEL));
    await click(button("Play First song"));
    await played.emit("timeupdate", { currentTime: 83.6, paused: false });
    await click(button("More options for First song"));
    await click(menuItem("Share"));

    expect(fake().share.open.mock.calls).toStrictEqual([
      [{ address: ADDRESS_1, start: 83, title: "First song – Band A" }],
    ]);
  });

  it("leaves the name out of the link of a song a link opened with none, named by its address alone", async () => {
    const address = "9".repeat(64);

    await mountWithCatalog(CATALOG, [], { link: { address } });
    await click(button("Queue"));
    await click(button(`More options for ${shortAddress(address)}`));
    await click(menuItem("Share"));

    expect(fake().share.open.mock.calls).toStrictEqual([[{ address }]]);
  });

  it("gives no Share to a song that is a file of the OS, nor on an OS before share links", async () => {
    await mountWithCatalog();
    await click(button("Album Two, Album · Solo B"));
    await click(button("More options for Other song"));

    expect(menuLabels()).not.toContain("Share");

    fake().dropShare();
    await click(button("Home"));
    await click(button(ALBUM_ONE_LABEL));
    await click(button("More options for First song"));

    expect(menuLabels()).not.toContain("Share");
    expect(menuLabels()).toContain("Copy Autonomi address");
  });

  it("names a song's link by its title alone when it has no artist, and starts it only partway", () => {
    expect(
      [
        "Lone song",
        shortAddress(ADDRESS_1),
      ].map((title) =>
        songShareTitle({ id: "t-lone", source: { address: ADDRESS_1 }, title })
      )
    ).toStrictEqual(["Lone song", undefined]);
    expect([
      shareStart(0.9, 120),
      shareStart(83.6, 120),
      shareStart(120, 120),
      shareStart(42, 0),
    ]).toStrictEqual([undefined, 83, undefined, 42]);
  });
});
