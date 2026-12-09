import { act, StrictMode, useEffect } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import { type AppStoreRequest } from "components/apps/AppStore/types";
import StorageFull from "components/system/Dialogs/StorageFull";
import {
  createStorageFullGate,
  STORAGE_FULL_PID,
  STORAGE_FULL_QUIET_MS,
  storageFullDialogs,
  storageFullSummary,
  storageFullText,
  storageFullTitle,
} from "components/system/Dialogs/StorageFull/functions";
import { type StorageFullRequest } from "components/system/Dialogs/StorageFull/types";
import useStorageFullDialog, {
  type StorageFullPlace,
} from "components/system/Dialogs/StorageFull/useStorageFullDialog";
import { endNotice, getNotices } from "components/system/Notices/functions";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";


const MB = 1024 * 1024;

type FakeProcess = {
  appStore?: AppStoreRequest;
  closing?: boolean;
  minimized?: boolean;
  storageFull?: StorageFullRequest;
};

const mockProcesses: Record<string, FakeProcess> = {};
const mockListeners = new Set<() => void>();
const mockEmptyProcess: FakeProcess = {};
const notifyProcesses = (): void => {
  mockListeners.forEach((listener) => listener());
};
const mockArgument = jest.fn();
const mockCloseWithTransition = jest.fn((id: string) => {
  mockProcesses[id] = { ...mockProcesses[id], closing: true };
  notifyProcesses();
});
const mockMinimize = jest.fn();
const mockOpen = jest.fn<void, [string, FakeProcess?, string?]>();
const mockSetForegroundId = jest.fn();
const mockTitle = jest.fn();

const mockLagging = { renders: 0 };

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcess: (id: string) =>
    mockProcesses[id] as unknown as ReturnType<
      typeof ProcessContext.getProcess
    >,
  getProcesses: () =>
    mockProcesses as unknown as ReturnType<typeof ProcessContext.getProcesses>,
  useProcess: (id: string) => {
    const { useSyncExternalStore } =
      jest.requireActual<typeof ReactModule>("react");

    return useSyncExternalStore(
      (listener) => {
        mockListeners.add(listener);

        return () => mockListeners.delete(listener);
      },
      () => {
        if (mockLagging.renders > 0) {
          mockLagging.renders -= 1;

          return mockEmptyProcess;
        }

        return mockProcesses[id] ?? mockEmptyProcess;
      }
    ) as unknown as ReturnType<typeof ProcessContext.useProcess>;
  },
  useProcessesActions: () =>
    ({
      argument: mockArgument,
      closeWithTransition: mockCloseWithTransition,
      minimize: mockMinimize,
      open: mockOpen,
      title: mockTitle,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({ setForegroundId: mockSetForegroundId }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
}));
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

const PAINT: StorageFullRequest = {
  icon: "/System/Icons/paint.webp",
  identity: "paint",
  limit: 50 * MB,
  name: "Paint",
  used: 50 * MB - 512,
};

let container: HTMLDivElement;
let root: Root;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const mount = async (element: React.JSX.Element): Promise<void> => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root.render(<ThemeProvider theme={defaultTheme}>{element}</ThemeProvider>);
  });
  await settle();
};

const openDialog = async (
  request: StorageFullRequest | undefined,
  strict = false
): Promise<void> => {
  mockProcesses[STORAGE_FULL_PID] = request ? { storageFull: request } : {};

  const dialog = <StorageFull id={STORAGE_FULL_PID} />;

  await mount(strict ? <StrictMode>{dialog}</StrictMode> : dialog);
};

const removeProcess = async (): Promise<void> => {
  delete mockProcesses[STORAGE_FULL_PID];
  await act(async () => {
    notifyProcesses();
    root.unmount();
    await Promise.resolve();
  });
  container.remove();
};

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) => element.textContent === label
  );

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const click = async (element: Element): Promise<void> => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
  await settle();
};

const actEnvironment = (): void => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
};

const resetProcesses = (): void => {
  Object.keys(mockProcesses).forEach((pid) => delete mockProcesses[pid]);
  jest.clearAllMocks();
};

const gateAt = (): {
  gate: ReturnType<typeof createStorageFullGate>;
  setTime: (ms: number) => void;
} => {
  let time = 1_000_000;
  const gate = createStorageFullGate(() => time);

  return {
    gate,
    setTime: (ms) => {
      time = ms;
    },
  };
};

describe("the storage-full dialog's words", () => {
  it("names the app, what it keeps and its limit", () => {
    expect(storageFullTitle(PAINT)).toBe("Storage for Paint is full");
    expect(storageFullText(PAINT)).toBe(
      "Paint is using 50 MB of 50 MB and cannot save more. Increase its storage limit, or clear some of its data."
    );
    expect(storageFullText({ ...PAINT, limit: MB, used: 1000 * 1024 })).toBe(
      "Paint is using 1000 KB of 1 MB and cannot save more. Increase its storage limit, or clear some of its data."
    );
  });

  it("says the same sizes in the notice's shorter words", () => {
    expect(storageFullSummary({ ...PAINT, limit: MB, used: 802 * 1024 })).toBe(
      "Paint is using 802 KB of 1 MB and cannot save more."
    );
  });

  it("shows the id when the name is empty, and no hidden characters", () => {
    const override = String.fromCodePoint(0x20_2e);

    expect(storageFullTitle({ identity: "paint", name: "" })).toBe(
      "Storage for paint is full"
    );
    expect(storageFullTitle({ identity: "x", name: `Pa${override}int` })).toBe(
      "Storage for Paint is full"
    );
  });
});

describe("the storage-full gate", () => {
  it("lets one dialog open per app at a time, however many writes are refused", () => {
    const { gate } = gateAt();

    expect(
      Array.from({ length: 50 }, () => gate.claim("paint", 50 * MB))
    ).toStrictEqual([true, ...Array.from({ length: 49 }, () => false)]);
    expect(gate.claim("vim", 50 * MB)).toBe(true);
  });

  it("stays quiet for two minutes after the dialog went, at the same limit", () => {
    const { gate, setTime } = gateAt();

    gate.claim("paint", 50 * MB);
    gate.release("paint");

    const answers = [STORAGE_FULL_QUIET_MS - 1, STORAGE_FULL_QUIET_MS].map(
      (since) => {
        setTime(1_000_000 + since);

        return gate.claim("paint", 50 * MB);
      }
    );

    expect(answers).toStrictEqual([false, true]);
    expect(STORAGE_FULL_QUIET_MS).toBe(2 * 60 * 1000);
  });

  it("opens again at once when the app's limit changed since", () => {
    const { gate, setTime } = gateAt();

    gate.claim("paint", 50 * MB);
    gate.release("paint");
    setTime(1_000_001);

    expect(gate.claim("paint", 200 * MB)).toBe(true);
    gate.release("paint");
    expect(gate.claim("paint", 200 * MB)).toBe(false);
  });

  it("ends the quiet time when the clock went back, and ignores a release with nothing open", () => {
    const { gate, setTime } = gateAt();

    gate.release("paint");
    gate.claim("paint", 50 * MB);
    gate.release("paint");
    setTime(999_999);

    expect(gate.claim("paint", 50 * MB)).toBe(true);
  });
});

type Show = (request: StorageFullRequest, place?: StorageFullPlace) => void;

const mountOpener = async (
  gate: ReturnType<typeof createStorageFullGate>
): Promise<{ show: Show }> => {
  const handle: { show?: Show } = {};
  const Opener = (): null | React.JSX.Element => {
    const show = useStorageFullDialog(gate);

    useEffect(() => {
      handle.show = show;
    }, [show]);

    // eslint-disable-next-line unicorn/no-null
    return null;
  };

  await mount(<Opener />);

  return {
    show: (request, place) => {
      if (!handle.show) throw new Error("not mounted");
      act(() => handle.show?.(request, place));
    },
  };
};

const IN_BACKGROUND: StorageFullPlace = { inFront: false };

const shownNotices = (): Record<string, unknown>[] =>
  getNotices().map(({ action, icon, id, text, title }) => ({
    action: action?.label,
    icon,
    id,
    text,
    title,
  }));

const endShownNotice = (
  end: "action" | "closed" | "timeout" = "closed"
): void => {
  act(() => {
    const [notice] = getNotices();

    if (!notice) throw new Error("No notice");

    endNotice(notice.id, end);
    if (end === "action") notice.action?.onClick();
  });
};

const openedRequest = (call = 0): StorageFullRequest | undefined =>
  mockOpen.mock.calls[call]?.[1]?.storageFull;

describe("useStorageFullDialog", () => {
  beforeAll(actEnvironment);
  beforeEach(resetProcesses);

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("stays open when its first render sees no record of its process yet", async () => {
    mockLagging.renders = 2;
    await openDialog(PAINT);

    expect(mockCloseWithTransition).not.toHaveBeenCalled();
    expect(container.textContent).toContain(storageFullText(PAINT));
  });

  it("opens the OS dialog once for a burst of refusals, with the app's icon", async () => {
    const gate = createStorageFullGate(() => 5);
    const { show } = await mountOpener(gate);

    Array.from({ length: 20 }, () => show(PAINT));

    expect(mockOpen.mock.calls).toStrictEqual([
      [STORAGE_FULL_PID, { storageFull: PAINT }, PAINT.icon],
    ]);
  });

  it("opens none for two minutes after it went, and again for a new limit", async () => {
    let time = 0;
    const gate = createStorageFullGate(() => time);
    const { show } = await mountOpener(gate);

    show(PAINT);
    gate.release(PAINT.identity);
    time = STORAGE_FULL_QUIET_MS - 1;
    show(PAINT);
    show({ ...PAINT, limit: 100 * MB, used: 100 * MB });

    expect(
      mockOpen.mock.calls.map(([, process]) => process?.storageFull)
    ).toStrictEqual([PAINT, { ...PAINT, limit: 100 * MB, used: 100 * MB }]);
  });

  it("shows a notice, not the dialog, for an app whose window is not in front", async () => {
    const gate = createStorageFullGate(() => 5);
    const { show } = await mountOpener(gate);

    Array.from({ length: 5 }, () => show(PAINT, IN_BACKGROUND));

    expect(mockOpen).not.toHaveBeenCalled();
    expect(shownNotices()).toStrictEqual([
      {
        action: "Change limit",
        icon: PAINT.icon,
        id: "storage-full:paint",
        text: "Paint is using 50 MB of 50 MB and cannot save more.",
        title: "Storage for Paint is full",
      },
    ]);
    endShownNotice();
  });

  it("opens the App Store at the app's storage limit from the notice's button", async () => {
    const { show } = await mountOpener(createStorageFullGate(() => 5));

    show(PAINT, IN_BACKGROUND);
    endShownNotice("action");

    expect(mockOpen.mock.calls).toStrictEqual([
      ["AppStore", { appStore: { app: "paint", section: "storage" } }],
    ]);
    expect(getNotices()).toHaveLength(0);
  });

  it("lets a dialog take over from a notice the user may not have seen", async () => {
    const gate = createStorageFullGate(() => 0);
    const { show } = await mountOpener(gate);

    show(PAINT, IN_BACKGROUND);

    const noticesBefore = getNotices().length;

    show(PAINT);

    expect({
      dialogs: mockOpen.mock.calls.length,
      noticesBefore,
    }).toStrictEqual({
      dialogs: 1,
      noticesBefore: 1,
    });
    expect(getNotices()).toHaveLength(0);
    expect(openedRequest()).toStrictEqual(PAINT);
  });

  it("starts both quiet times over when the app's limit changes, also back to an earlier limit", () => {
    let time = 0;
    const gate = createStorageFullGate(() => time);
    const { identity, limit } = PAINT;

    gate.claim(identity, limit, "dialog");
    gate.release(identity);
    time = 1000;
    const atRaised = gate.claim(identity, 2 * limit, "notice");
    gate.release(identity, "notice");
    time = 2000;

    const noticeBack = gate.claim(identity, limit, "notice");
    gate.release(identity, "notice");
    const dialogBack = gate.claim(identity, limit, "dialog");

    expect({ atRaised, dialogBack, noticeBack }).toStrictEqual({
      atRaised: true,
      dialogBack: true,
      noticeBack: true,
    });
  });

  it("keeps a dialog's quiet time for dialogs and notices, but not a notice's for dialogs", async () => {
    let time = 0;
    const gate = createStorageFullGate(() => time);
    const { show } = await mountOpener(gate);

    show(PAINT, IN_BACKGROUND);
    endShownNotice("timeout");
    time = 1000;
    show(PAINT);

    const afterNotice = mockOpen.mock.calls.length;

    gate.release(PAINT.identity);
    time += STORAGE_FULL_QUIET_MS - 1;
    show(PAINT);
    show(PAINT, IN_BACKGROUND);

    const quiet = {
      dialogs: mockOpen.mock.calls.length,
      notices: getNotices().length,
    };

    time += 1;
    show(PAINT);

    expect({ afterNotice, quiet }).toStrictEqual({
      afterNotice: 1,
      quiet: { dialogs: 1, notices: 0 },
    });
    expect(mockOpen).toHaveBeenCalledTimes(2);
  });

  it("gives the focus back to the app when the user closes its dialog, not when the App Store takes over", async () => {
    const returnFocus = jest.fn();
    const { show } = await mountOpener(createStorageFullGate(() => 5));

    show(PAINT, { inFront: true, returnFocus });

    const request = openedRequest();

    request?.onClose?.("change-limit");

    const afterChangeLimit = returnFocus.mock.calls.length;

    request?.onClose?.("close");

    expect({
      afterChangeLimit,
      afterClose: returnFocus.mock.calls.length,
      words: request && storageFullText(request),
    }).toStrictEqual({
      afterChangeLimit: 0,
      afterClose: 1,
      words: storageFullText(PAINT),
    });
  });

  it("never gives a notice the focus or the app a focus back", async () => {
    const returnFocus = jest.fn();
    const { show } = await mountOpener(createStorageFullGate(() => 5));
    const focused = document.activeElement;

    show(PAINT, { inFront: false, returnFocus });
    endShownNotice("closed");

    expect({
      focus: document.activeElement === focused,
      returned: returnFocus.mock.calls.length,
    }).toStrictEqual({ focus: true, returned: 0 });
  });
});

describe("the storage-full dialog window", () => {
  beforeAll(actEnvironment);
  beforeEach(resetProcesses);

  it("is drawn by the OS with the title, the words and two buttons, Close focused", async () => {
    await openDialog({ ...PAINT, identity: "paint-a" });

    const dialog = container.querySelector("[role=alertdialog]");
    const describedBy = dialog?.getAttribute("aria-describedby") ?? "";

    expect(mockTitle).toHaveBeenCalledWith(
      STORAGE_FULL_PID,
      "Storage for Paint is full"
    );
    expect({
      described: document.querySelector(`[id="${describedBy}"]`)?.textContent,
      icon: container.querySelector("img")?.dataset.icon,
      label: dialog?.getAttribute("aria-label"),
    }).toStrictEqual({
      described: storageFullText(PAINT),
      icon: PAINT.icon,
      label: "Storage for Paint is full",
    });
    expect(
      [...container.querySelectorAll("button")].map(
        ({ textContent }) => textContent
      )
    ).toStrictEqual(["Change storage limit", "Close"]);
    expect(document.activeElement).toBe(button("Close"));
    await removeProcess();
  });

  it("opens the App Store at the app's storage limit and closes", async () => {
    await openDialog({ ...PAINT, identity: "paint-b" });
    await click(button("Change storage limit"));

    expect(mockOpen).toHaveBeenCalledWith("AppStore", {
      appStore: { app: "paint-b", section: "storage" },
    });
    expect(mockCloseWithTransition).toHaveBeenCalledWith(STORAGE_FULL_PID);
    await removeProcess();
  });

  it("moves an App Store that is already open, minimised, to the app and to the front", async () => {
    mockProcesses.AppStore = { minimized: true };
    await openDialog({ ...PAINT, identity: "paint-c" });
    await click(button("Change storage limit"));

    expect({
      argument: mockArgument.mock.calls,
      foreground: mockSetForegroundId.mock.calls,
      minimize: mockMinimize.mock.calls,
      open: mockOpen.mock.calls,
    }).toStrictEqual({
      argument: [
        ["AppStore", "appStore", { app: "paint-c", section: "storage" }],
      ],
      foreground: [["AppStore"]],
      minimize: [["AppStore"]],
      open: [],
    });
    await removeProcess();
  });

  it("moves a running App Store once the click is over, after the OS's own end-of-click foreground", async () => {
    mockProcesses.AppStore = {};
    await openDialog({ ...PAINT, identity: "paint-i" });

    window.addEventListener(
      "click",
      () => {
        mockSetForegroundId(STORAGE_FULL_PID);
      },
      { once: true }
    );
    act(() => {
      button("Change storage limit").dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true })
      );
    });

    const duringClick = {
      argument: mockArgument.mock.calls.length,
      foreground: mockSetForegroundId.mock.calls.length,
    };

    await settle();

    expect(duringClick).toStrictEqual({ argument: 0, foreground: 1 });
    expect({
      argument: mockArgument.mock.calls,
      foreground: mockSetForegroundId.mock.calls,
    }).toStrictEqual({
      argument: [
        ["AppStore", "appStore", { app: "paint-i", section: "storage" }],
      ],
      foreground: [[STORAGE_FULL_PID], ["AppStore"]],
    });
    await removeProcess();
  });

  it("only closes on Close and on Escape", async () => {
    await openDialog({ ...PAINT, identity: "paint-d" });
    await click(button("Close"));
    await removeProcess();
    await openDialog({ ...PAINT, identity: "paint-e" });
    act(() => {
      container
        .querySelector("[role=alertdialog]")
        ?.dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
        );
    });
    await settle();

    expect(mockCloseWithTransition.mock.calls).toStrictEqual([
      [STORAGE_FULL_PID],
      [STORAGE_FULL_PID],
    ]);
    expect(mockOpen).not.toHaveBeenCalled();
    await removeProcess();
  });

  it("keeps the app's dialog counted as open until it closes, then starts the quiet time", async () => {
    const identity = "paint-f";

    expect(storageFullDialogs.claim(identity, PAINT.limit)).toBe(true);
    await openDialog({ ...PAINT, identity });
    expect(storageFullDialogs.claim(identity, PAINT.limit)).toBe(false);

    await click(button("Close"));
    await removeProcess();

    expect([
      storageFullDialogs.claim(identity, PAINT.limit),
      storageFullDialogs.claim(identity, 2 * PAINT.limit),
    ]).toStrictEqual([false, true]);
  });

  it("lets the app's dialog go from the gate as soon as it is closing", async () => {
    const identity = "paint-h";

    storageFullDialogs.claim(identity, PAINT.limit);
    await openDialog({ ...PAINT, identity });
    await click(button("Close"));

    expect(mockProcesses[STORAGE_FULL_PID]?.closing).toBe(true);
    expect(storageFullDialogs.claim(identity, 3 * PAINT.limit)).toBe(true);
    await removeProcess();
  });

  it("counts a development double mount as still open", async () => {
    const identity = "paint-g";

    storageFullDialogs.claim(identity, PAINT.limit);
    await openDialog({ ...PAINT, identity }, true);

    expect(storageFullDialogs.claim(identity, 9 * MB)).toBe(false);
    await removeProcess();
  });

  it("tells its request once that the user closed it: Close, Escape or its window's own close", async () => {
    const closes = Array.from({ length: 3 }, () => jest.fn<void, [string]>());

    await openDialog({ ...PAINT, identity: "paint-j", onClose: closes[0] });
    await click(button("Close"));
    await removeProcess();
    await openDialog({ ...PAINT, identity: "paint-k", onClose: closes[1] });
    act(() => {
      container
        .querySelector("[role=alertdialog]")
        ?.dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
        );
    });
    await settle();
    await removeProcess();
    await openDialog({ ...PAINT, identity: "paint-l", onClose: closes[2] });
    act(() => mockCloseWithTransition(STORAGE_FULL_PID));
    await settle();
    await removeProcess();

    expect(closes.map(({ mock }) => mock.calls)).toStrictEqual([
      [["close"]],
      [["close"]],
      [["close"]],
    ]);
  });

  it("tells its request that the App Store took over when its button was used", async () => {
    const onClose = jest.fn();

    await openDialog({ ...PAINT, identity: "paint-m", onClose });
    await click(button("Change storage limit"));
    await removeProcess();

    expect(onClose.mock.calls).toStrictEqual([["change-limit"]]);
  });

  it("tells nothing while it stays open, a development double mount too", async () => {
    const onClose = jest.fn();

    storageFullDialogs.claim("paint-n", PAINT.limit);
    await openDialog({ ...PAINT, identity: "paint-n", onClose }, true);

    const whileOpen = onClose.mock.calls.length;

    await removeProcess();

    expect({ gone: onClose.mock.calls, whileOpen }).toStrictEqual({
      gone: [["close"]],
      whileOpen: 0,
    });
  });

  it("closes itself when opened without a request", async () => {
    await openDialog(undefined);

    expect(mockCloseWithTransition).toHaveBeenCalledWith(STORAGE_FULL_PID);
    expect(container.querySelector("[role=alertdialog]")).toBeNull();
    await removeProcess();
  });
});
