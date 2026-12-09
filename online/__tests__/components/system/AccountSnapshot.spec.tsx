import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import SnapshotAddress, {
  COPIED_TEXT,
  COPY_LABEL,
  NOT_COPIED_TEXT,
  SNAPSHOT_ADDRESS_LABEL,
} from "components/system/Taskbar/Files/SnapshotAddress";
import { lastBackupText, NOT_BACKED_UP_TEXT } from "hooks/useListBackup";
import { shortAddress } from "utils/apps/autonomiLinks";
import { LIST_BACKUPS_KEY, resetListBackup } from "utils/apps/backUpList";
import { CURRENT_USER_KEY } from "utils/wallet";


const WALLET = `0x${"ab".repeat(20)}`;
const LIST = "75a9c299bdfccca1b219a16c5ea36ae19824fe8d1113ff425159d39c9ca02384";
const SAVED = {
  at: 1_764_517_200_000,
  files: 3,
  listAddress: LIST,
  pointerAddress: "c".repeat(64),
};

let container: HTMLDivElement;
let root: Root;

const flush = async (): Promise<void> => {
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      })
  );
};

const render = async (): Promise<void> => {
  act(() => root.render(<SnapshotAddress />));
  await flush();
};

const copyButton = (): HTMLButtonElement | null =>
  container.querySelector("button.copy");

describe("the Account panel's OS snapshot address", () => {
  const writeText = jest.fn((_text: string) => Promise.resolve());

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(navigator, { clipboard: { writeText } });
  });

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(CURRENT_USER_KEY, WALLET);
    resetListBackup();
    writeText.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("shows the address of the snapshot last saved with this wallet, and when", async () => {
    localStorage.setItem(LIST_BACKUPS_KEY, JSON.stringify({ [WALLET]: SAVED }));
    await render();

    expect(container.textContent).toContain(SNAPSHOT_ADDRESS_LABEL);
    expect([
      container.querySelector(".address span")?.textContent,
      container.querySelector(".address span")?.getAttribute("title"),
      container.querySelector(".saved")?.textContent,
    ]).toStrictEqual([shortAddress(LIST), LIST, lastBackupText(SAVED)]);
  });

  it("copies the whole address, and says so", async () => {
    localStorage.setItem(LIST_BACKUPS_KEY, JSON.stringify({ [WALLET]: SAVED }));
    await render();

    act(() => copyButton()?.click());
    await flush();

    expect(writeText).toHaveBeenCalledWith(LIST);
    expect(copyButton()?.textContent).toBe(COPIED_TEXT);
  });

  it("shows the whole address to copy by hand when the browser refuses", async () => {
    localStorage.setItem(LIST_BACKUPS_KEY, JSON.stringify({ [WALLET]: SAVED }));
    writeText.mockRejectedValueOnce(new Error("denied"));
    await render();

    act(() => copyButton()?.click());
    await flush();

    expect(container.querySelector("[role=alert]")?.textContent).toBe(
      `${NOT_COPIED_TEXT} ${LIST}`
    );
    expect(copyButton()?.textContent).toBe(COPY_LABEL);
  });

  it("says none was saved from this browser for this wallet, another wallet's left out", async () => {
    localStorage.setItem(
      LIST_BACKUPS_KEY,
      JSON.stringify({ [`0x${"cd".repeat(20)}`]: SAVED })
    );
    await render();

    expect(container.textContent).toContain(NOT_BACKED_UP_TEXT);
    expect(copyButton()).toBeNull();
  });
});
