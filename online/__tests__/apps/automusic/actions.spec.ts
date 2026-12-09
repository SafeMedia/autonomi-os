import { osError } from "__tests__/apps/automusic/fakeOs";
import {
  ADDRESS_1,
  ALBUM_ONE_LABEL,
  button,
  buttonByText,
  click,
  fake,
  field,
  menuItem,
  MIX_LABEL,
  mountWithCatalog,
  openContextMenu,
  OTHER_ID,
  query,
  queryAll,
  rowTitles,
  text,
  type,
  unmount,
} from "__tests__/apps/automusic/harness";
import { NOT_A_PICTURE_TEXT } from "apps/automusic/App";
import {
  DOWNLOAD_CANCELLED_TEXT,
  NOT_SAVED_TEXT,
  savedText,
  SAVING_ANOTHER_TEXT,
} from "apps/automusic/download";
import { EDIT_TITLE } from "apps/automusic/EditDetailsSheet";
import { type FileDownloaded, type Os } from "apps/automusic/os";


const MP3 = new Uint8Array([
  0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);

type DownloadFiles = NonNullable<Os["autonomi"]["downloadFiles"]>;

const giveDownloadFiles = (
  answer: () => ReturnType<DownloadFiles>
): jest.Mock<ReturnType<DownloadFiles>, Parameters<DownloadFiles>> => {
  const downloadFiles = jest.fn<
    ReturnType<DownloadFiles>,
    Parameters<DownloadFiles>
  >(answer);

  fake().autonomi.downloadFiles = downloadFiles;

  return downloadFiles;
};

const downloadFirstSong = async (): Promise<void> => {
  await click(button(ALBUM_ONE_LABEL));
  await openContextMenu(queryAll(".track")[0]);
  await click(menuItem("Download"));
};

const written = (): { liked: unknown[]; playlists: { tracks: string[] }[] } =>
  JSON.parse(fake().folderText("AutoMusic.json")) as {
    liked: unknown[];
    playlists: { tracks: string[] }[];
  };

describe("the actions of AutoMusic's menus", () => {
  afterEach(unmount);

  it("edits a song's details, written to the catalog", async () => {
    await mountWithCatalog();
    await click(button(ALBUM_ONE_LABEL));
    await openContextMenu(queryAll(".track")[0]);
    await click(menuItem("Edit details…"));

    expect(text()).toContain(EDIT_TITLE);
    expect(field("Title").value).toBe("First song");

    await type(field("Title"), "Renamed song");
    await type(field("Year"), "2001");
    await click(buttonByText("Save"));

    expect(query('[role="dialog"]')).toBeUndefined();
    expect(fake().folderText("AutoMusic.json")).toContain("Renamed song");
    expect(rowTitles()).toStrictEqual(["Renamed song", "Second song"]);
  });

  it("removes a song from the library after asking, its hearts and playlists too", async () => {
    await mountWithCatalog();
    await click(button(ALBUM_ONE_LABEL));
    await openContextMenu(queryAll(".track")[1]);
    await click(menuItem("Remove from library"));

    expect(
      fake().requests.some(({ method }) => method === "dialog.confirm")
    ).toBe(true);
    expect(rowTitles()).toStrictEqual(["First song"]);
    expect(fake().folderText("AutoMusic.json")).not.toContain("Second song");
    expect(written().liked).toHaveLength(0);
  });

  it("saves a song to Downloads under its title, through the OS", async () => {
    await mountWithCatalog();
    fake().autonomi.download.mockResolvedValue({
      bytes: new Uint8Array(MP3).buffer,
      contentType: "audio/mpeg",
      size: MP3.length,
    });
    await click(button(ALBUM_ONE_LABEL));
    await openContextMenu(queryAll(".track")[0]);
    await click(menuItem("Download"));

    expect(fake().downloads.map(({ name }) => name)).toStrictEqual([
      "First song.mp3",
    ]);
    expect(text()).toContain(savedText("First song.mp3"));
  });

  it("has the OS download a song and save it on this computer where it does so (downloadFiles), named by its title and the type the OS reads", async () => {
    await mountWithCatalog();
    fake().autonomi.head.mockResolvedValue({
      contentType: "audio/mpeg",
      size: MP3.length,
    });

    const saved: FileDownloaded = { name: "First song.mp3", size: MP3.length };
    const downloadFiles = giveDownloadFiles(() =>
      Promise.resolve({ files: [saved] })
    );

    await downloadFirstSong();

    const [[files, options]] = downloadFiles.mock.calls;

    expect([files, options.to]).toStrictEqual([
      [{ address: ADDRESS_1, name: "First song.mp3" }],
      "computer",
    ]);
    expect([
      fake().autonomi.download.mock.calls.length,
      fake().downloads.length,
    ]).toStrictEqual([0, 0]);
    expect(text()).toContain(savedText("First song.mp3"));
  });

  it("says what came of a song the OS was to save: not saved at its question, cancelled, the OS saving another; the pack's own download where the OS answers unsupported", async () => {
    await mountWithCatalog();
    fake().autonomi.head.mockResolvedValue({
      contentType: "audio/mpeg",
      size: MP3.length,
    });

    const answers: (() => ReturnType<DownloadFiles>)[] = [
      () => Promise.reject(osError("cancelled", "Cancelled")),
      () =>
        Promise.resolve({
          files: [
            {
              failure: {
                code: "cancelled",
                message: "Cancelled before it was downloaded.",
              },
            },
          ],
        }),
      () => Promise.reject(osError("busy", "Another download runs")),
      () => Promise.reject(osError("unsupported", "Not in this OS")),
    ];
    const said: string[] = [];

    giveDownloadFiles(() => (answers.shift() ?? answers[0])());
    fake().autonomi.download.mockResolvedValue({
      bytes: new Uint8Array(MP3).buffer,
      contentType: "audio/mpeg",
      size: MP3.length,
    });

    for (const sentence of [
      NOT_SAVED_TEXT,
      DOWNLOAD_CANCELLED_TEXT,
      SAVING_ANOTHER_TEXT,
      savedText("First song.mp3"),
    ]) {
      // eslint-disable-next-line no-await-in-loop
      await downloadFirstSong();
      if (text().includes(sentence)) said.push(sentence);
    }

    expect(said).toHaveLength(4);
    expect(fake().downloads.map(({ name }) => name)).toStrictEqual([
      "First song.mp3",
    ]);
  });

  it("leaves a download the OS runs going when another is asked for, which the OS refuses while it runs", async () => {
    await mountWithCatalog();
    fake().autonomi.head.mockResolvedValue({
      contentType: "audio/mpeg",
      size: MP3.length,
    });

    const downloadFiles = giveDownloadFiles(() =>
      downloadFiles.mock.calls.length === 1
        ? new Promise(() => {
            // empty
          })
        : Promise.reject(osError("busy", "Another download runs"))
    );

    await downloadFirstSong();
    await downloadFirstSong();

    expect([
      downloadFiles.mock.calls.length,
      downloadFiles.mock.calls[0][1].signal?.aborted,
    ]).toStrictEqual([2, false]);
    expect(text()).toContain(SAVING_ANOTHER_TEXT);
  });

  it("moves a song down a playlist, and says when a cover picture cannot be drawn", async () => {
    await mountWithCatalog();
    await click(button(MIX_LABEL));

    expect(rowTitles()).toStrictEqual(["First song", "Other song"]);

    await openContextMenu(queryAll(".track")[0]);
    await click(menuItem("Move down"));

    expect(rowTitles()).toStrictEqual(["Other song", "First song"]);
    expect(written().playlists[0].tracks[0]).toBe(OTHER_ID);

    fake().picks = [
      fake().addFile("cover.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
    ];
    await click(button("More options for Mix"));
    await click(menuItem("Change cover…"));

    expect(text()).toContain(NOT_A_PICTURE_TEXT);
  });
});
