import { readFileSync } from "fs";
import { join } from "path";
import { FOLDER, osError } from "__tests__/apps/dbviewer/fakeOs";
import {
  button,
  buttonByText,
  chipNames,
  click,
  fake,
  folderRecord,
  mount,
  mountInOs,
  peopleRecord,
  prepareFolder,
  queryAll,
  recordText,
  serveFile,
  settle,
  text,
  unmount,
} from "__tests__/apps/dbviewer/harness";
import {
  DOWNLOAD_CANCELLED_TEXT,
  downloadingText,
} from "apps/dbviewer/download";
import {
  CANCEL_LABEL,
  SAMPLE_ADDRESS,
  SAMPLE_LABEL,
  SAMPLE_SIZE,
  SAMPLE_STEM,
  sampleText,
  WITHOUT_FOLDER_LABEL,
} from "apps/dbviewer/StartPage";


const SAMPLE_FILE = `${SAMPLE_STEM}.sqlite`;
const SAMPLE_BYTES = Uint8Array.from(
  readFileSync(join(process.cwd(), "samples/dbviewer/animals.sqlite"))
);

const offered = (): boolean =>
  queryAll("button").some(({ textContent }) => textContent === SAMPLE_LABEL);

describe("the sample database", () => {
  afterEach(unmount);

  it("is offered under the box with no database open, saying what it is and where its copy goes, with nothing asked of the network", async () => {
    await mountInOs({ "files.folder": true }, true);

    expect(chipNames()).toStrictEqual([]);
    expect(offered()).toBe(true);
    expect(sampleText(FOLDER)).toBe(
      "A made-up database of zoos, their animals and keepers (800 KB), free to download; a copy is saved in Documents/Databases."
    );
    expect(text()).toContain(sampleText(FOLDER));
    expect([
      ...fake().autonomi.head.mock.calls,
      ...fake().autonomi.download.mock.calls,
    ]).toStrictEqual([]);
  });

  it("downloads the sample's address through the OS with a click, a read that pays nothing", async () => {
    await mountInOs({ "files.folder": true }, true);
    serveFile("application/vnd.sqlite3", SAMPLE_BYTES);
    await click(buttonByText(SAMPLE_LABEL));
    await settle(12);

    expect(fake().autonomi.head).toHaveBeenCalledWith(
      SAMPLE_ADDRESS,
      expect.anything()
    );
    expect(fake().autonomi.download).toHaveBeenCalledWith(
      SAMPLE_ADDRESS,
      expect.objectContaining({ maxBytes: 1_000_000_000 })
    );
    expect(fake().autonomi.upload).not.toHaveBeenCalled();
  });

  it("keeps the sample in the folder as animals.sqlite, recorded with its address, and opens it on the search page", async () => {
    await mountInOs({ "files.folder": true }, true);
    serveFile("application/vnd.sqlite3", SAMPLE_BYTES);
    await click(buttonByText(SAMPLE_LABEL));
    await settle(12);

    expect(fake().folderFiles.get(SAMPLE_FILE)?.bytes).toStrictEqual(
      SAMPLE_BYTES
    );
    expect(folderRecord().sources).toMatchObject([
      {
        address: SAMPLE_ADDRESS,
        file: SAMPLE_FILE,
        kind: "sqlite",
        name: SAMPLE_FILE,
        size: SAMPLE_SIZE,
      },
    ]);
    expect(chipNames()).toStrictEqual([SAMPLE_FILE]);
    expect(text()).toContain("SQLite · 800 KB · 8 tables, 9885 rows");
  });

  it("opens the sample from the folder once it is kept there, with no download", async () => {
    prepareFolder(
      [{ contents: SAMPLE_BYTES, path: SAMPLE_FILE }],
      recordText([
        peopleRecord({
          address: SAMPLE_ADDRESS,
          file: SAMPLE_FILE,
          id: "s-sample000000",
          name: SAMPLE_FILE,
        }),
      ])
    );
    fake().emit("launch", {});
    await mount();
    await click(buttonByText(SAMPLE_LABEL));
    await settle(12);

    expect(fake().autonomi.download).not.toHaveBeenCalled();
    expect(chipNames()).toStrictEqual([SAMPLE_FILE]);
  });

  it("keeps the sample while the window is open when there is no folder, and shows it again with no second download", async () => {
    await mountInOs({ "files.folder": true });
    await click(buttonByText(WITHOUT_FOLDER_LABEL));

    expect(text()).toContain(sampleText());

    serveFile("application/vnd.sqlite3", SAMPLE_BYTES);
    await click(buttonByText(SAMPLE_LABEL));
    await settle(12);

    expect(chipNames()).toStrictEqual([SAMPLE_FILE]);
    expect(fake().folderFiles.size).toBe(0);

    await click(button("DBViewer: the start screen"));
    await click(buttonByText(WITHOUT_FOLDER_LABEL));
    await click(buttonByText(SAMPLE_LABEL));
    await settle(12);

    expect(fake().autonomi.download).toHaveBeenCalledTimes(1);
    expect(chipNames()).toStrictEqual([SAMPLE_FILE]);
  });

  it("shows the download's progress in place of the box and the button, and Cancel stops it", async () => {
    await mountInOs({ "files.folder": true }, true);
    fake().autonomi.head.mockResolvedValue({
      contentType: "application/vnd.sqlite3",
      size: SAMPLE_SIZE,
    });
    fake().autonomi.download.mockImplementation(
      async (_address, options) =>
        new Promise((_resolve, reject) => {
          options?.onProgress?.({
            loaded: SAMPLE_SIZE / 2,
            phase: "downloading",
            total: SAMPLE_SIZE,
          });
          options?.signal?.addEventListener("abort", () => {
            reject(osError("cancelled", "The download was cancelled"));
          });
        })
    );
    await click(buttonByText(SAMPLE_LABEL));

    expect(text()).toContain(downloadingText(SAMPLE_SIZE / 2, SAMPLE_SIZE));
    expect(offered()).toBe(false);

    await click(buttonByText(CANCEL_LABEL));

    expect(text()).toContain(DOWNLOAD_CANCELLED_TEXT);
    expect(offered()).toBe(true);
    expect(fake().folderFiles.size).toBe(0);
  });

  it("says what went wrong when the sample cannot be downloaded, and offers it again", async () => {
    await mountInOs({ "files.folder": true }, true);
    fake().autonomi.head.mockResolvedValue({
      contentType: "application/vnd.sqlite3",
      size: SAMPLE_SIZE,
    });
    fake().autonomi.download.mockRejectedValue(
      osError("failed", "The download from the Autonomi network failed")
    );
    await click(buttonByText(SAMPLE_LABEL));
    await settle(12);

    expect(
      queryAll('[role="alert"]').map(({ textContent }) => textContent)
    ).toStrictEqual(["The download from the Autonomi network failed."]);
    expect(chipNames()).toStrictEqual([]);
    expect(fake().folderFiles.size).toBe(0);
    expect(offered()).toBe(true);
  });
});
