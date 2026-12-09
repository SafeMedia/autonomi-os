import { act, useEffect } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import ShareLink from "components/system/Dialogs/ShareLink";
import {
  clockTime,
  COPIED_LABEL,
  COPY_LABEL,
  COPY_REFUSED_TEXT,
  PUBLIC_OS_TEXT,
  SHARE_LINK_PID,
  SHARE_SHEET_LABEL,
  SHARE_WINDOW_WIDTH,
  shareText,
  shareWindowHeight,
  startLabel,
} from "components/system/Dialogs/ShareLink/functions";
import { type ShareLinkRequest } from "components/system/Dialogs/ShareLink/types";
import useShareLinkDialog from "components/system/Dialogs/ShareLink/useShareLinkDialog";
import type * as ProcessContext from "contexts/process";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";


type FakeProcess = { closing?: boolean; shareLink?: ShareLinkRequest };

const mockProcesses: Record<string, FakeProcess> = {};
const mockListeners = new Set<() => void>();
const mockEmptyProcess: FakeProcess = {};
const notifyProcesses = (): void => {
  mockListeners.forEach((listener) => listener());
};
const mockCloseWithTransition = jest.fn((id: string) => {
  mockProcesses[id] = { ...mockProcesses[id], closing: true };
  notifyProcesses();
});
const mockOpen = jest.fn<void, [string, unknown?, string?]>();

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
      closeWithTransition: mockCloseWithTransition,
      open: mockOpen,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

const ADDRESS = "a".repeat(64);
const PID = "ShareLink";

let container: HTMLDivElement;
let root: Root;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 3; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const show = async (request: ShareLinkRequest): Promise<void> => {
  mockProcesses[PID] = { shareLink: request };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <ShareLink id={PID} />
      </ThemeProvider>
    )
  );
  await settle();
};

const button = (text: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll("button")].find(
    ({ textContent }) => textContent === text
  );

const shownUrl = (): string =>
  container.querySelector<HTMLInputElement>("input[type='text']")?.value ?? "";

describe("the OS's Share window", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete mockProcesses[PID];
    jest.clearAllMocks();
    Object.assign(navigator, { share: undefined });
  });

  it("shows the link that opens the app at what it names, and says it leads to the public OS from this computer's own", async () => {
    await show({
      identity: "autotube",
      link: { address: ADDRESS, title: "LEGO" },
      name: "AutoTube",
    });

    expect(container.textContent).toContain(shareText("AutoTube", "LEGO"));
    expect(shownUrl()).toBe(
      `${PUBLIC_OS_URL}?app=autotube&address=${ADDRESS}&title=LEGO`
    );
    expect(container.textContent).toContain(PUBLIC_OS_TEXT);
    expect(button(SHARE_SHEET_LABEL)).toBeUndefined();
  });

  it("copies the link from its own click, and says Copied", async () => {
    const writeText = jest.fn(() => Promise.resolve());

    Object.assign(navigator, { clipboard: { writeText } });
    await show({ link: { address: ADDRESS }, name: "the Autonomi Browser" });

    act(() => button(COPY_LABEL)?.click());
    await settle();

    expect(writeText).toHaveBeenCalledWith(
      `${PUBLIC_OS_URL}?address=${ADDRESS}`
    );
    expect(button(COPIED_LABEL)).toBeDefined();
  });

  it("says copying was refused, and selects the link for the keyboard", async () => {
    Object.assign(navigator, {
      clipboard: { writeText: () => Promise.reject(new Error("no")) },
    });
    await show({ link: { address: ADDRESS }, name: "AutoTube" });

    act(() => button(COPY_LABEL)?.click());
    await settle();

    expect(container.textContent).toContain(COPY_REFUSED_TEXT);
    expect(document.activeElement).toBe(
      container.querySelector("input[type='text']")
    );
  });

  it("offers the start the app gave, off at first", async () => {
    await show({
      identity: "automusic",
      link: { address: ADDRESS, start: 83 },
      name: "AutoMusic",
    });

    const box = container.querySelector<HTMLInputElement>(
      "input[type='checkbox']"
    );

    expect(container.textContent).toContain(startLabel(83));
    expect(box?.checked).toBe(false);
    expect(shownUrl()).not.toContain("t=");

    act(() => box?.click());

    expect(shownUrl()).toBe(
      `${PUBLIC_OS_URL}?app=automusic&address=${ADDRESS}&t=83`
    );
  });

  it("hands the link to the device's share sheet where the browser has one", async () => {
    const share = jest.fn(() => Promise.resolve());

    Object.assign(navigator, { share });
    await show({
      identity: "ruffle",
      link: { address: ADDRESS, title: "Closure" },
      name: "Flash Player",
    });

    act(() => button(SHARE_SHEET_LABEL)?.click());

    expect(share).toHaveBeenCalledWith({
      title: "Closure",
      url: `${PUBLIC_OS_URL}?app=flash&address=${ADDRESS}&title=Closure`,
    });
  });

  it("stays open when its first render sees no record of its process yet", async () => {
    mockLagging.renders = 2;
    await show({ link: { address: ADDRESS }, name: "AutoTube" });

    expect(mockCloseWithTransition).not.toHaveBeenCalled();
    expect(shownUrl()).toBe(`${PUBLIC_OS_URL}?address=${ADDRESS}`);
  });

  it("closes when it was opened without a link at all", async () => {
    mockProcesses[PID] = {};
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <ShareLink id={PID} />
        </ThemeProvider>
      )
    );
    await settle();

    expect(mockCloseWithTransition).toHaveBeenCalledWith(PID);
  });

  it("tells its request once that it went", async () => {
    const onClose = jest.fn();

    await show({ link: { address: ADDRESS }, name: "AutoTube", onClose });

    act(() => button("Close")?.click());
    await settle();

    expect(mockCloseWithTransition).toHaveBeenCalledWith(PID);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("writes times as a player shows them", () => {
    expect(clockTime(5)).toBe("0:05");
    expect(clockTime(83)).toBe("1:23");
    expect(clockTime(3723)).toBe("1:02:03");
  });

  it("opens as tall as what it shows, with the app's icon", () => {
    const request: ShareLinkRequest = {
      icon: "/System/Icons/autotube.webp",
      identity: "autotube",
      link: { address: ADDRESS, start: 10 },
      name: "AutoTube",
    };
    let openShare: ((given: ShareLinkRequest) => void) | undefined;
    const Opener: FC = () => {
      const opened = useShareLinkDialog();

      useEffect(() => {
        openShare = opened;
      }, [opened]);

      return <span hidden />;
    };

    container = document.createElement("div");
    root = createRoot(container);
    act(() => root.render(<Opener />));
    openShare?.(request);

    expect(mockOpen).toHaveBeenCalledWith(
      SHARE_LINK_PID,
      {
        defaultSize: {
          height: shareWindowHeight(true, true),
          width: SHARE_WINDOW_WIDTH,
        },
        shareLink: request,
      },
      request.icon
    );
  });
});
