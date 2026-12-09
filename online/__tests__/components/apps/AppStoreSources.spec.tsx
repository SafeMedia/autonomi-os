import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  ANOTHER_DOWNLOAD_TEXT,
  HIDE_DETAILS_LABEL,
  NO_SOURCES_TEXT,
  parseSourceArchives,
  SHOW_DETAILS_LABEL,
  SOURCES_FAILED_TEXT,
  SOURCES_NOTE,
} from "components/apps/AppStore/sourceArchives";
import SourceList from "components/apps/AppStore/SourceList";
import { resetSourceStore } from "components/apps/AppStore/useSourceStore";
import defaultTheme from "styles/defaultTheme";
import type * as SaveStream from "utils/apps/autonomiSaveStream";
import { type AutonomiSaveStream } from "utils/apps/autonomiSaveStream";


const hex = (character: string): string => character.repeat(64);

const LINUX = {
  autonomi: hex("a"),
  description: "The source of the Linux that Virtual x86 boots.",
  fileName: "linux-bin-source.tar",
  id: "linux-bin",
  licenses: "GPL-2.0, GPL-3.0, LGPL-2.1 and other licenses",
  name: "Linux image",
  sha256: hex("1"),
  size: 311_234_560,
};
const TIC80 = {
  autonomi: hex("b"),
  description: "The source of the TIC-80 pack.",
  fileName: "tic80-source.zip",
  id: "tic80",
  licenses: "MIT and LGPL-2.1-or-later",
  name: "TIC-80",
  sha256: hex("2"),
  size: 2_464_597,
};

const served: { list?: unknown; status: number } = {
  list: [LINUX, TIC80],
  status: 200,
};

const fakeFetch = jest.fn((url: string) =>
  Promise.resolve(
    url === "/packs/sources.json" && served.status === 200
      ? ({
          json: () => Promise.resolve(served.list),
          ok: true,
          status: 200,
        } as Response)
      : ({ ok: false, status: served.status } as Response)
  )
);

type FakeStream = AutonomiSaveStream & {
  progress: (served: number) => void;
  settle: { reject: (error: Error) => void; resolve: () => void };
};

const opened: { options: SaveStream.SaveStreamOptions; stream: FakeStream }[] =
  [];
let openFailure: Error | undefined;

const cancelled = (): Error =>
  Object.assign(new Error("The download was cancelled"), {
    name: "AbortError",
  });

const fakeStream = (options: SaveStream.SaveStreamOptions): FakeStream => {
  const settle: Partial<FakeStream["settle"]> = {};
  const servedPromise = new Promise<void>((resolve, reject) => {
    settle.reject = reject;
    settle.resolve = resolve;
  });

  servedPromise.catch(() => {
    // empty
  });

  return {
    close: jest.fn(() => settle.reject?.(cancelled())),
    progress: (bytes) => options.onProgress?.(bytes),
    served: servedPromise,
    settle: settle as FakeStream["settle"],
    size: options.size,
    start: jest.fn(),
    url: `http://localhost/__autonomi_stream/${"c".repeat(32)}/file`,
  };
};

jest.mock<Partial<typeof SaveStream>>("utils/apps/autonomiSaveStream", () => ({
  openAutonomiSaveStream: (
    _address: string,
    options: SaveStream.SaveStreamOptions
  ) => {
    if (openFailure) return Promise.reject(openFailure);

    const stream = fakeStream(options);

    opened.push({ options, stream });

    return Promise.resolve(stream);
  },
}));

let container: HTMLDivElement;
let root: Root;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 8; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (refreshKey = 0): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <SourceList refreshKey={refreshKey} />
      </ThemeProvider>
    )
  );
  await settle();
};

const close = (): void => {
  act(() => root.unmount());
  container.remove();
};

const text = (selector: string): string[] =>
  [...container.querySelectorAll(selector)].map(
    (element) => element.textContent ?? ""
  );

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.textContent?.trim() === label ||
      element.getAttribute("aria-label") === label
  );

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const click = async (label: string): Promise<void> => {
  act(() => button(label).click());
  await settle();
};

const card = (fileName: string): HTMLElement => {
  const match = [...container.querySelectorAll("li.source")].find((item) =>
    item.querySelector(".facts")?.textContent?.startsWith(fileName)
  );

  if (!match) throw new Error(`No card for ${fileName}`);

  return match as HTMLElement;
};

const status = (fileName: string): string | undefined =>
  card(fileName).querySelector(".status, .warning")?.textContent ?? undefined;

const startDownload = async (fileName: string): Promise<FakeStream> => {
  await render();
  await click(`Download ${fileName}`);

  if (opened.length !== 1) throw new Error(`${opened.length} streams opened`);

  return opened[0].stream;
};

describe("the App Store's Source code section", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    window.fetch = fakeFetch as unknown as typeof fetch;
  });

  beforeEach(() => {
    served.list = [LINUX, TIC80];
    served.status = 200;
    opened.length = 0;
    openFailure = undefined;
    fakeFetch.mockClear();
    resetSourceStore();
  });

  afterEach(() => {
    close();
  });

  it("lists the archives under its heading, with the note, read with the cache revalidated", async () => {
    await render();

    expect(text(".sources-group h3")).toStrictEqual(["Source code (2)"]);
    expect(text(".sources-group .hint")).toStrictEqual([SOURCES_NOTE]);
    expect(text(".source-name")).toStrictEqual(["Linux image", "TIC-80"]);
    expect(fakeFetch).toHaveBeenCalledWith("/packs/sources.json", {
      cache: "no-cache",
    });
  });

  it("says of each what it is the source of, its file, size and licenses, with Download", async () => {
    await render();

    expect(text(".description")).toStrictEqual([
      LINUX.description,
      TIC80.description,
    ]);
    expect(text(".facts")[0]).toContain(
      "linux-bin-source.tar · 296 MB · Licenses: GPL-2.0, GPL-3.0, LGPL-2.1 and other licenses"
    );
    expect(text(".facts")[1]).toContain(
      "tic80-source.zip · 2.35 MB · Licenses: MIT and LGPL-2.1-or-later"
    );
    expect([
      button("Download linux-bin-source.tar").disabled,
      button("Download tic80-source.zip").disabled,
    ]).toStrictEqual([false, false]);
  });

  it("shows an archive's checksum and address on request, in text that can be copied", async () => {
    await render();

    expect(container.querySelector(".details")).toBeNull();
    await click(SHOW_DETAILS_LABEL);
    expect(text(".details .key")).toStrictEqual([
      `SHA-256 ${hex("1")}`,
      `Autonomi address ${hex("a")}`,
    ]);
    expect(button(HIDE_DETAILS_LABEL)).toBeDefined();
    await click(HIDE_DETAILS_LABEL);
    expect(container.querySelector(".details")).toBeNull();
  });

  it("opens the stream for an archive's address, size and type, starts it, and says so", async () => {
    const stream = await startDownload("tic80-source.zip");

    expect(opened[0].options).toMatchObject({
      contentType: "application/zip",
      name: "tic80-source.zip",
      size: TIC80.size,
    });
    expect(stream.start).toHaveBeenCalledTimes(1);
    expect(status("tic80-source.zip")).toBe(
      "Found: the browser is starting the download…"
    );
    expect(button("Cancel the download of tic80-source.zip")).toBeDefined();
  });

  it("lets one download run at a time", async () => {
    await startDownload("tic80-source.zip");

    expect({
      disabled: button("Download linux-bin-source.tar").disabled,
      title: button("Download linux-bin-source.tar").title,
    }).toStrictEqual({ disabled: true, title: ANOTHER_DOWNLOAD_TEXT });
  });

  it("shows how far the download is as the browser is handed the file", async () => {
    const stream = await startDownload("tic80-source.zip");

    act(() => stream.progress(1_048_576));
    await settle();

    const bar = card("tic80-source.zip").querySelector("progress");

    expect(status("tic80-source.zip")).toBe(
      "Downloading tic80-source.zip to this computer: 1.00 MB of 2.35 MB"
    );
    expect({ max: bar?.max, value: bar?.value }).toStrictEqual({
      max: TIC80.size,
      value: 1_048_576,
    });
  });

  it("says Downloaded at the end, frees the other archives, and Dismiss takes the outcome off", async () => {
    const stream = await startDownload("tic80-source.zip");

    act(() => stream.settle.resolve());
    await settle();
    expect(status("tic80-source.zip")).toBe(
      "Downloaded: the browser saved tic80-source.zip (2.35 MB) with your downloads."
    );
    expect(card("tic80-source.zip").querySelector("progress")).toBeNull();
    expect(button("Download linux-bin-source.tar").disabled).toBe(false);

    await click("Dismiss the outcome of the download of tic80-source.zip");
    expect(status("tic80-source.zip")).toBeUndefined();
  });

  it("says why a download stopped, as a warning", async () => {
    const stream = await startDownload("linux-bin-source.tar");

    act(() =>
      stream.settle.reject(
        new Error(
          "The nodes that hold that file on the Autonomi network are busy; try again shortly"
        )
      )
    );
    await settle();

    const warning = card("linux-bin-source.tar").querySelector(".warning");

    expect(warning?.getAttribute("role")).toBe("alert");
    expect(warning?.textContent).toBe(
      "Stopped: The nodes that hold that file on the Autonomi network are busy; try again shortly."
    );
    expect(button("Download linux-bin-source.tar").disabled).toBe(false);
  });

  it("says why the stream could not be opened", async () => {
    openFailure = Object.assign(
      new Error("Could not reach the Autonomi network"),
      { name: "AutonomiDownloadError", reason: "unreachable" }
    );
    await render();
    await click("Download linux-bin-source.tar");

    expect(status("linux-bin-source.tar")).toBe(
      "Stopped: Could not reach the Autonomi network."
    );
  });

  it("is cancelled with Cancel", async () => {
    const stream = await startDownload("linux-bin-source.tar");

    await click("Cancel the download of linux-bin-source.tar");

    expect(stream.close).toHaveBeenCalledTimes(1);
    expect(status("linux-bin-source.tar")).toBe("The download was cancelled.");
    expect(button("Download linux-bin-source.tar").disabled).toBe(false);
  });

  it("goes on while the store is closed, and a store opened again shows where it is", async () => {
    const stream = await startDownload("linux-bin-source.tar");

    close();
    stream.progress(2_097_152);
    await render();

    expect(status("linux-bin-source.tar")).toBe(
      "Downloading linux-bin-source.tar to this computer: 2.00 MB of 296 MB"
    );
    act(() => stream.settle.resolve());
    await settle();
    expect(status("linux-bin-source.tar")).toContain("Downloaded");
  });

  it("reads the list again at Refresh", async () => {
    await render();
    served.list = [TIC80];
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <SourceList refreshKey={1} />
        </ThemeProvider>
      )
    );
    await settle();

    expect(text(".sources-group h3")).toStrictEqual(["Source code (1)"]);
    expect(fakeFetch).toHaveBeenCalledTimes(2);
  });

  it("says when none is listed, and when the list could not be read", async () => {
    served.status = 404;
    await render();
    expect(text(".sources-group .hint")).toStrictEqual([
      SOURCES_NOTE,
      NO_SOURCES_TEXT,
    ]);
    close();

    served.status = 500;
    await render();
    expect(text(".sources-group .hint")).toStrictEqual([
      SOURCES_NOTE,
      SOURCES_FAILED_TEXT,
    ]);
  });

  it("leaves out entries that are not an archive, and says how many", async () => {
    served.list = [
      LINUX,
      { ...TIC80, sha256: "short" },
      { ...TIC80, id: "linux-bin" },
      { ...TIC80, fileName: "tic80.exe" },
      { ...TIC80, autonomi: "nowhere" },
      { ...TIC80, size: -1 },
    ];
    await render();

    expect(text(".source-name")).toStrictEqual(["Linux image"]);
    expect(text(".left-out")).toStrictEqual([
      "5 entries were left out: see the console.",
    ]);
  });

  it("validates as the node spec of the shipped list does", () => {
    expect(parseSourceArchives([LINUX, TIC80])).toStrictEqual([LINUX, TIC80]);
    expect(parseSourceArchives("nothing")).toStrictEqual([]);
    expect(
      parseSourceArchives([{ ...LINUX, autonomi: hex("A") }])[0]?.autonomi
    ).toBe(hex("a"));
  });
});
