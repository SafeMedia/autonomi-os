import { act, useEffect } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import AutonomiPrice from "components/system/Dialogs/AutonomiPrice";
import {
  AUTONOMI_PRICE_PID,
  autonomiPriceText,
  LARGE_UPLOAD_SIZE,
  PAY_DELAY_MS,
} from "components/system/Dialogs/AutonomiPrice/functions";
import { type AutonomiPriceRequest } from "components/system/Dialogs/AutonomiPrice/types";
import useAutonomiPriceDialog, {
  type AskAutonomiPrice,
  type AskLargeUpload,
  useLargeUploadQuestion,
} from "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog";
import type * as ProcessContext from "contexts/process";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { type AutonomiPriceQuestion } from "utils/apps/bridgeAutonomi";
import {
  type LargeUploadQuestion,
  largeUploadText,
  UPLOAD_ANYWAY,
} from "utils/apps/largeUploads";
import { getFormattedSize } from "utils/functions";


type FakeProcess = {
  autonomiPrice?: AutonomiPriceRequest;
  closing?: boolean;
  defaultSize?: { height: number; width: number };
};

const mockProcesses: Record<string, FakeProcess> = {};
const mockListeners = new Set<() => void>();
const mockEmptyProcess: FakeProcess = {};
const mockCloseWithTransition = jest.fn((id: string) => {
  mockProcesses[id] = { ...mockProcesses[id], closing: true };
  mockListeners.forEach((listener) => listener());
});
const mockOpen = jest.fn<void, [string, FakeProcess?, string?]>();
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
      closeWithTransition: mockCloseWithTransition,
      open: mockOpen,
      title: mockTitle,
    }) as unknown as ReturnType<typeof ProcessContext.useProcessesActions>,
}));
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

const QUESTION: AutonomiPriceQuestion = {
  appName: "Tube App",
  cost: { atto: "300000000000000", text: "0.0003 ANT" },
  name: "holiday.mp4",
  size: 52_428_800,
};
const TEXT = `Tube App wants to upload holiday.mp4 (${getFormattedSize(52_428_800)}). Uploading costs about 0.0003 ANT. The file becomes a public file on Autonomi; it cannot be deleted.`;
const LARGE: LargeUploadQuestion = {
  appName: "Tube App",
  name: "holiday.mov",
  size: 300 * 1024 * 1024,
};

let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 0): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, ms);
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
  answer = jest.fn(),
  signal = new AbortController().signal
): Promise<jest.Mock> => {
  mockProcesses[AUTONOMI_PRICE_PID] = {
    autonomiPrice: {
      ...QUESTION,
      answer,
      icon: "/System/Icons/autotube.webp",
      signal,
    },
  };
  await mount(<AutonomiPrice id={AUTONOMI_PRICE_PID} />);

  return answer;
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

describe("the OS's price question for an app's upload", () => {
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    Object.keys(mockProcesses).forEach((pid) => delete mockProcesses[pid]);
    jest.clearAllMocks();
  });

  it("stays open when its first render sees no record of its process yet, the question unanswered", async () => {
    mockLagging.renders = 2;

    const answer = await openDialog();

    expect(mockCloseWithTransition).not.toHaveBeenCalled();
    expect(answer).not.toHaveBeenCalled();
  });

  describe("its words", () => {
    it("names the app, the file and its size, the price, and that the file is public for good", async () => {
      await mount(<span />);

      expect(autonomiPriceText(QUESTION)).toBe(TEXT);
      expect(
        autonomiPriceText({
          ...QUESTION,
          cost: { atto: "1", text: "up to 0.0003 ANT" },
        })
      ).toContain("Uploading costs up to 0.0003 ANT.");
    });

    it("says, before a large upload on a phone, the file and its size, that the page may close, and that a resume pays nothing twice", async () => {
      await mount(<span />);

      const text = largeUploadText(LARGE);

      expect(text).toMatch(
        /^Tube App wants to upload holiday\.mov \(300 MB\)\. /
      );
      expect(text).toContain("the page may close partway through");
      expect(text).toContain("A computer is safer.");
      expect(text).toContain(
        "resume the upload in the Uploads window with the same file: nothing is paid twice."
      );
    });
  });

  describe("the dialog", () => {
    it("asks titled with the app's name and with its icon, Cancel focused and Pay off for a moment", async () => {
      await openDialog();

      expect(mockTitle).toHaveBeenCalledWith(AUTONOMI_PRICE_PID, "Tube App");
      expect(container.querySelector("[role=alertdialog] p")?.textContent).toBe(
        TEXT
      );
      expect(document.activeElement).toBe(button("Cancel"));
      expect(button("Pay").disabled).toBe(true);

      await settle(PAY_DELAY_MS / 2);

      expect(button("Pay").disabled).toBe(false);
    });

    it("answers yes to Pay, once, and closes", async () => {
      const answer = await openDialog();

      await settle(PAY_DELAY_MS / 2);
      await click(button("Pay"));

      expect(answer.mock.calls).toStrictEqual([[true]]);
      expect(mockCloseWithTransition).toHaveBeenCalledWith(AUTONOMI_PRICE_PID);
    });

    it("answers no to Cancel and to Escape", async () => {
      const answer = await openDialog();

      await click(button("Cancel"));

      expect(answer.mock.calls).toStrictEqual([[false]]);

      act(() => root.unmount());
      container.remove();
      delete mockProcesses[AUTONOMI_PRICE_PID];

      const escaped = await openDialog();

      act(() => {
        container
          .querySelector("[role=alertdialog]")
          ?.dispatchEvent(
            new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
          );
      });
      await settle();

      expect(escaped.mock.calls).toStrictEqual([[false]]);
    });

    it("goes, answering no, when the question is taken back", async () => {
      const question = new AbortController();
      const answer = await openDialog(jest.fn(), question.signal);

      act(() => question.abort());
      await settle();

      expect(mockCloseWithTransition).toHaveBeenCalledWith(AUTONOMI_PRICE_PID);
      expect(answer.mock.calls).toStrictEqual([[false]]);
    });

    it("goes at once for a question taken back before it showed", async () => {
      const question = new AbortController();

      question.abort();

      const answer = await openDialog(jest.fn(), question.signal);

      expect(mockCloseWithTransition).toHaveBeenCalledWith(AUTONOMI_PRICE_PID);
      expect(answer.mock.calls).toStrictEqual([[false]]);
    });

    it("asks before a large upload on a phone with Upload anyway, off for a moment, and Cancel focused", async () => {
      const answer = jest.fn();

      mockProcesses[AUTONOMI_PRICE_PID] = {
        autonomiPrice: {
          ...LARGE,
          answer,
          large: true,
          signal: new AbortController().signal,
        },
      };
      await mount(<AutonomiPrice id={AUTONOMI_PRICE_PID} />);

      expect(container.querySelector("[role=alertdialog] p")?.textContent).toBe(
        largeUploadText(LARGE)
      );
      expect(document.activeElement).toBe(button("Cancel"));
      expect([
        [...container.querySelectorAll("button")].map(
          ({ textContent }) => textContent
        ),
        button(UPLOAD_ANYWAY).disabled,
        button(UPLOAD_ANYWAY).title,
      ]).toStrictEqual([[UPLOAD_ANYWAY, "Cancel"], true, ""]);

      await settle(PAY_DELAY_MS / 2);
      await click(button(UPLOAD_ANYWAY));

      expect(answer.mock.calls).toStrictEqual([[true]]);
    });

    it("closes a window opened by hand, with nothing to ask", async () => {
      mockProcesses[AUTONOMI_PRICE_PID] = {};
      await mount(<AutonomiPrice id={AUTONOMI_PRICE_PID} />);

      expect(mockCloseWithTransition).toHaveBeenCalledWith(AUTONOMI_PRICE_PID);
      expect(container.querySelector("[role=alertdialog]")).toBeNull();
    });
  });

  describe("asking it", () => {
    let ask: AskAutonomiPrice;

    const Asker: FC = () => {
      const current = useAutonomiPriceDialog();

      useEffect(() => {
        ask = current;
      }, [current]);

      return <span hidden />;
    };

    it("opens the dialog with the question and the app's icon, and resolves with its first answer", async () => {
      await mount(<Asker />);

      const { signal } = new AbortController();
      const answered = ask(QUESTION, signal, "/System/Icons/autotube.webp");
      const [pid, args, icon] = mockOpen.mock.calls[0];

      args?.autonomiPrice?.answer(true);
      args?.autonomiPrice?.answer(false);

      await expect(answered).resolves.toBe(true);
      expect([pid, icon]).toStrictEqual([
        AUTONOMI_PRICE_PID,
        "/System/Icons/autotube.webp",
      ]);
      expect(args?.autonomiPrice).toMatchObject({ ...QUESTION, signal });
    });

    it("answers no when the question is taken back, and opens nothing for one taken back already", async () => {
      await mount(<Asker />);

      const question = new AbortController();
      const answered = ask(QUESTION, question.signal);

      question.abort();

      await expect(answered).resolves.toBe(false);
      await expect(ask(QUESTION, question.signal)).resolves.toBe(false);
      expect(mockOpen).toHaveBeenCalledTimes(1);
    });

    it("gives the front back to the app that asked, once, when the user answers", async () => {
      await mount(<Asker />);

      const returnFocus = jest.fn();
      const answered = ask(
        QUESTION,
        new AbortController().signal,
        undefined,
        returnFocus
      );
      const [, args] = mockOpen.mock.calls[0];

      expect(returnFocus).not.toHaveBeenCalled();

      args?.autonomiPrice?.answer(true);
      args?.autonomiPrice?.answer(false);

      await expect(answered).resolves.toBe(true);
      expect(returnFocus).toHaveBeenCalledTimes(1);
    });

    it("leaves the front where it is when the question is taken back", async () => {
      await mount(<Asker />);

      const returnFocus = jest.fn();
      const question = new AbortController();
      const answered = ask(QUESTION, question.signal, undefined, returnFocus);
      const [, args] = mockOpen.mock.calls[0];

      question.abort();
      args?.autonomiPrice?.answer(false);

      await expect(answered).resolves.toBe(false);
      expect(returnFocus).not.toHaveBeenCalled();
    });

    it("opens the question before a large upload on a phone at its own size, and resolves with its answer", async () => {
      let askLarge: AskLargeUpload | undefined;
      const LargeAsker: FC = () => {
        const current = useLargeUploadQuestion();

        useEffect(() => {
          askLarge = current;
        }, [current]);

        return <span hidden />;
      };

      await mount(<LargeAsker />);

      const { signal } = new AbortController();
      const answered = askLarge?.(LARGE, signal, "/System/Icons/autotube.webp");
      const [pid, args] = mockOpen.mock.calls[0];

      args?.autonomiPrice?.answer(false);

      await expect(answered).resolves.toBe(false);
      expect(pid).toBe(AUTONOMI_PRICE_PID);
      expect(args?.autonomiPrice).toMatchObject({
        ...LARGE,
        large: true,
        signal,
      });
      expect(args?.defaultSize).toStrictEqual(LARGE_UPLOAD_SIZE);
    });

    it("is back in the app after Cancel in the dialog", async () => {
      await mount(<Asker />);

      const returnFocus = jest.fn();
      const answered = ask(
        QUESTION,
        new AbortController().signal,
        "/System/Icons/autotube.webp",
        returnFocus
      );
      const [pid, args] = mockOpen.mock.calls[0];

      mockProcesses[pid] = args ?? {};
      act(() => {
        root.render(
          <ThemeProvider theme={defaultTheme}>
            <Asker />
            <AutonomiPrice id={pid} />
          </ThemeProvider>
        );
      });
      await settle();

      expect(returnFocus).not.toHaveBeenCalled();

      await click(button("Cancel"));

      await expect(answered).resolves.toBe(false);
      expect(returnFocus).toHaveBeenCalledTimes(1);
    });
  });
});
