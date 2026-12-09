import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import type * as UseOpenUploadsModule from "components/apps/Uploads/useOpenUploads";
import Corner from "components/system/Desktop/Corner";
import { endNotice, showNotice } from "components/system/Notices/functions";
import defaultTheme from "styles/defaultTheme";
import { shortAddress } from "utils/apps/autonomiLinks";
import {
  askUploadPrice,
  clearUploadsHistory,
  finishUpload,
  resetUploads,
  startTrackedUpload,
  updateUpload,
  type UploadOutcome,
} from "utils/apps/uploads";
import { TASKBAR_HEIGHT } from "utils/constants";


const ADDRESS = "52af8a18".repeat(8);
const T0 = Date.UTC(2026, 9, 11, 12, 0, 0);
const UPLOADED: UploadOutcome = { address: ADDRESS, status: "uploaded" };

const mockOpenUploads = jest.fn();

jest.mock<Partial<typeof UseOpenUploadsModule>>(
  "components/apps/Uploads/useOpenUploads",
  () => ({
    __esModule: true,
    default: () => mockOpenUploads,
  })
);

let container: HTMLDivElement;
let root: Root;

const render = (): void => {
  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <Corner />
      </ThemeProvider>
    );
  });
};

const widget = (): HTMLElement | null =>
  container.querySelector<HTMLElement>("section[aria-labelledby]");

const rowNames = (): string[] =>
  [...(widget()?.querySelectorAll("li.upload .name") ?? [])].map(
    ({ textContent }) => textContent ?? ""
  );

const rowStatus = (index = 0): string =>
  widget()?.querySelectorAll("li.upload .status")[index]?.textContent ?? "";

const findButton = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll("button")].find(
    (element) =>
      element.textContent === label ||
      element.getAttribute("aria-label") === label
  );

const button = (label: string): HTMLButtonElement => {
  const match = findButton(label);

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const fire = (target: Element, event: Event): boolean => {
  let notCancelled = true;

  act(() => {
    notCancelled = target.dispatchEvent(event);
  });

  return notCancelled;
};

const click = (target: Element): boolean =>
  fire(target, new MouseEvent("click", { bubbles: true, cancelable: true }));

const wait = (ms: number): void => {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
};

const start = (
  name: string,
  resume?: (id: string) => void
): { id: string; signal: AbortSignal } => {
  let started = { id: "", signal: new AbortController().signal };

  act(() => {
    started = startTrackedUpload(
      { name, size: 2048, source: "Paint" },
      { resume }
    );
  });

  return started;
};

const unanswered = (): Promise<boolean> =>
  new Promise<boolean>(() => {
    // empty
  });

const startBatchFile = (
  name: string,
  batch: { count: number; id: string; index: number }
): { id: string; signal: AbortSignal } => {
  let started = { id: "", signal: new AbortController().signal };

  act(() => {
    started = startTrackedUpload({
      batch,
      name,
      size: 2048,
      source: "Add files to Autonomi",
    });
  });

  return started;
};

const finish = async (id: string, outcome: UploadOutcome): Promise<void> => {
  await act(() => finishUpload(id, outcome));
};

const waiting = async (
  name: string,
  resume?: (id: string) => void
): Promise<jest.Mock> => {
  const discard = jest.fn(() => Promise.resolve());

  await finish(start(name, resume).id, {
    retained: { discard } as unknown as AntSdk.UploadRecovery,
    status: "cancelled",
  });

  return discard;
};

describe("the upload widget", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.useFakeTimers({ now: T0 });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    render();
  });

  afterEach(() => {
    act(() => {
      endNotice("storage-full:paint", "closed");
      resetUploads();
      root.unmount();
    });
    container.remove();
    sessionStorage.clear();
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it("is not there while there is nothing to show", () => {
    expect(widget()).toBeNull();
    expect(container.querySelector("section[aria-live]")).not.toBeNull();
  });

  it("shows an upload as it starts: its name, a bar, what it does, and Cancel", () => {
    start("picture.png");

    expect(rowNames()).toStrictEqual(["picture.png"]);
    expect(widget()?.querySelector("progress")?.hasAttribute("value")).toBe(
      false
    );
    expect(rowStatus()).toBe("Preparing the upload…");
    expect(findButton("Cancel the upload of picture.png")).toBeDefined();
  });

  it("says where a file of the OS is, as the Uploads window does, and nothing for another", () => {
    start("picture.png");
    act(() => {
      startTrackedUpload({
        name: "notes.txt",
        path: "/Users/Public/Desktop/notes.txt",
        size: 8,
        source: "Files to update",
      });
    });

    const where = [...(widget()?.querySelectorAll("li.upload") ?? [])].map(
      (row) => row.querySelector(".where")?.getAttribute("title") ?? ""
    );

    expect(rowNames()).toStrictEqual(["notes.txt", "picture.png"]);
    expect(where).toStrictEqual(["/Users/Public/Desktop/notes.txt", ""]);
    expect(widget()?.querySelector(".where")?.textContent).toBe(
      "/Users/Public/Desktop/notes.txt"
    );
  });

  it("lists the five most recent uploads, and how many more there are", () => {
    for (let index = 0; index < 7; index += 1) {
      start(`${index}.png`);
      wait(1);
    }

    expect(rowNames()).toStrictEqual([
      "6.png",
      "5.png",
      "4.png",
      "3.png",
      "2.png",
    ]);
    expect(findButton("+2 more")).toBeDefined();
  });

  it("opens the Uploads window from +N more, and from its header", () => {
    for (let index = 0; index < 6; index += 1) start(`${index}.png`);

    click(button("+1 more"));
    click(button("Uploads"));

    expect(mockOpenUploads).toHaveBeenCalledTimes(2);
  });

  it("stops an upload with its Cancel", () => {
    const { signal } = start("picture.png");

    click(button("Cancel the upload of picture.png"));

    expect(signal.aborted).toBe(true);
    expect(findButton("Cancel the upload of picture.png")).toBeUndefined();
  });

  it("lists the files of a batch as one row named by their count, their names under it, one status and one Cancel that stops them all", () => {
    const signals = ["a.png", "b.png", "c.png"].map((name, index) =>
      startBatchFile(name, { count: 3, id: "batch-1", index })
    );

    expect(rowNames()).toStrictEqual(["3 files"]);
    expect(widget()?.querySelector(".where")?.textContent).toBe(
      "a.png, b.png, c.png"
    );
    expect(rowStatus()).toBe("Preparing the upload…");
    click(button("Cancel the upload of 3 files"));
    expect(signals.map(({ signal }) => signal.aborted)).toStrictEqual([
      true,
      true,
      true,
    ]);
  });

  it("gives a file of a batch a row of its own, with its address, once it is uploaded", async () => {
    const [first] = ["a.png", "b.png"].map((name, index) =>
      startBatchFile(name, { count: 2, id: "batch-1", index })
    );

    await finish(first.id, UPLOADED);
    expect(rowNames()).toStrictEqual(["b.png", "a.png"]);
    expect(findButton("Copy the address of a.png")).toBeDefined();
  });

  it("has Pay and Cancel on a row whose price waits, where the window lets its rows answer it: Pay pays", async () => {
    const { id } = start("picture.png");
    let asked: Promise<boolean> = Promise.resolve(false);

    act(() => {
      updateUpload(id, {
        state: "awaitingConfirmation",
        statusText: "Uploading costs 0.0003 ANT.",
      });
      asked = askUploadPrice([id], unanswered);
    });

    expect([
      rowStatus(),
      button("Pay for picture.png").textContent,
      button("Cancel paying for picture.png").textContent,
    ]).toStrictEqual(["Uploading costs 0.0003 ANT.", "Pay", "Cancel"]);

    click(button("Pay for picture.png"));

    await expect(asked).resolves.toBe(true);
    expect(findButton("Pay for picture.png")).toBeUndefined();
  });

  it("pays for all the files of a batch with its row's one Pay, and Cancel declines", async () => {
    const files = ["a.png", "b.png"].map((name, index) =>
      startBatchFile(name, { count: 2, id: "batch-1", index })
    );
    const ids = files.map(({ id }) => id);
    let paid: Promise<boolean> = Promise.resolve(false);

    act(() => {
      ids.forEach((id) =>
        updateUpload(id, {
          state: "awaitingConfirmation",
          statusText: "Uploading 2 files together costs 0.0003 ANT.",
        })
      );
      paid = askUploadPrice(ids, unanswered);
    });
    click(button("Pay for 2 files"));

    await expect(paid).resolves.toBe(true);

    let declined: Promise<boolean> = Promise.resolve(true);

    act(() => {
      declined = askUploadPrice(ids, unanswered);
    });
    click(button("Cancel paying for 2 files"));

    await expect(declined).resolves.toBe(false);
  });

  it("has no Pay on a row whose price waits in a window that does not let its rows answer it", () => {
    const { id } = start("picture.png");

    act(() => {
      updateUpload(id, {
        state: "awaitingConfirmation",
        statusText:
          "Uploading costs 0.0003 ANT: waiting for your answer in Paint.",
      });
    });

    expect(findButton("Pay for picture.png")).toBeUndefined();
  });

  it("collapses to one line that counts the uploads and opens the window", async () => {
    start("a.png");
    start("b.png");
    await waiting("kept.png");
    await finish(start("done.png").id, UPLOADED);
    click(button("Hide the uploads"));

    expect(rowNames()).toStrictEqual([]);
    expect(button("Show the uploads").getAttribute("aria-expanded")).toBe(
      "false"
    );

    click(button("2 uploading, 1 waiting for Resume, 1 done"));

    expect(mockOpenUploads).toHaveBeenCalledTimes(1);

    click(button("Show the uploads"));

    expect(rowNames()).toHaveLength(4);
  });

  it("keeps a finished upload with its short address and Copy for 8 seconds, then goes", async () => {
    await finish(start("picture.png").id, UPLOADED);

    expect(rowStatus()).toBe("Uploaded");
    expect(widget()?.querySelector(".address .short")?.textContent).toBe(
      shortAddress(ADDRESS)
    );
    expect(findButton("Copy the address of picture.png")).toBeDefined();

    wait(7999);

    expect(rowNames()).toStrictEqual(["picture.png"]);

    wait(1);

    expect(widget()).toBeNull();
  });

  it("keeps why an upload failed for 8 seconds", async () => {
    await finish(start("picture.png").id, {
      status: "failed",
      text: "The upload failed: no peers.",
    });

    expect(rowStatus()).toBe("Failed: no peers.");

    wait(8000);

    expect(widget()).toBeNull();
  });

  it("keeps a finished upload while the pointer is on it, and lets it go once it leaves", async () => {
    await finish(start("picture.png").id, UPLOADED);
    fire(
      button("Uploads"),
      new MouseEvent("pointerover", {
        bubbles: true,
        relatedTarget: document.body,
      })
    );
    wait(20_000);
    start("other.png");

    expect(rowNames()).toStrictEqual(["other.png", "picture.png"]);

    fire(
      button("Uploads"),
      new MouseEvent("pointerout", {
        bubbles: true,
        relatedTarget: document.body,
      })
    );
    wait(0);

    expect(rowNames()).toStrictEqual(["other.png"]);
  });

  it("lets go of its hold when it empties under the pointer, as the window's Clear empties it", async () => {
    await finish(start("first.png").id, UPLOADED);
    fire(
      button("Uploads"),
      new MouseEvent("pointerover", {
        bubbles: true,
        relatedTarget: document.body,
      })
    );
    await act(() => clearUploadsHistory());

    expect(widget()).toBeNull();

    await finish(start("second.png").id, UPLOADED);
    wait(8000);

    expect(widget()).toBeNull();
  });

  it("keeps a finished upload while the focus is in it, and lets it go once it leaves", async () => {
    const outside = document.createElement("input");

    document.body.append(outside);
    await finish(start("picture.png").id, UPLOADED);
    act(() => button("Copy the address of picture.png").focus());
    wait(20_000);

    expect(rowNames()).toStrictEqual(["picture.png"]);

    act(() => outside.focus());
    wait(0);
    outside.remove();

    expect(widget()).toBeNull();
  });

  it("lets a finished upload go once the button that had the focus went with what it was for", async () => {
    const { id } = start("picture.png");

    act(() => button("Cancel the upload of picture.png").focus());
    click(button("Cancel the upload of picture.png"));
    await finish(id, { status: "cancelled" });
    wait(8000);

    expect(widget()).toBeNull();
  });

  it("keeps a paid upload waiting, with Resume and Discard, until one is pressed", async () => {
    const resume = jest.fn();
    const discard = await waiting("kept.png", resume);

    wait(60_000);
    click(button("Resume"));

    expect(resume).toHaveBeenCalledTimes(1);

    click(button("Discard"));

    expect(discard).toHaveBeenCalledTimes(1);
    expect(rowStatus()).toBe(
      "Discarded after the payment went out; the payment is not refunded."
    );

    wait(8000);

    expect(widget()).toBeNull();
  });

  it("is put away by Close until it has something new to show: another upload", () => {
    start("picture.png");

    act(() => button("Close").click());

    expect(widget()).toBeNull();

    start("song.mp3");

    expect(rowNames()).toStrictEqual(["song.mp3", "picture.png"]);
  });

  it("is put away by Close until an upload it showed changes: one finishing", async () => {
    const { id } = start("picture.png");

    act(() => button("Close").click());

    expect(widget()).toBeNull();

    await finish(id, UPLOADED);

    expect(rowNames()).toStrictEqual(["picture.png"]);
  });

  it("stays away after Close while nothing changes, a paid upload waiting for Resume too", async () => {
    await waiting("film.mp4");

    act(() => button("Close").click());
    render();

    expect(widget()).toBeNull();
  });

  it("sits over the notices in the desktop's bottom right corner, above the taskbar", () => {
    start("picture.png");
    act(() => {
      showNotice({
        id: "storage-full:paint",
        title: "Storage for Paint is full",
      });
    });

    const corner = widget()?.parentElement as HTMLElement;
    const notices = container.querySelector("section[aria-live]");

    expect([...corner.children]).toStrictEqual([widget(), notices]);
    expect(getComputedStyle(corner)).toMatchObject({
      bottom: `${TASKBAR_HEIGHT + 12}px`,
      flexDirection: "column",
      position: "fixed",
      right: "12px",
    });
    expect(getComputedStyle(notices as Element).position).not.toBe("fixed");
  });

  it("takes no focus or front from the window the user works in", () => {
    const outsideClick = jest.fn();

    start("picture.png");
    document.addEventListener("click", outsideClick);

    expect(
      fire(
        button("Uploads"),
        new MouseEvent("mousedown", { bubbles: true, cancelable: true })
      )
    ).toBe(false);

    click(button("Uploads"));
    document.removeEventListener("click", outsideClick);

    expect(outsideClick).not.toHaveBeenCalled();
  });
});
