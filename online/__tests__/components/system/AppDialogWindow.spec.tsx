import { act, useEffect } from "react";
import type * as ReactModule from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import AppDialog from "components/system/Dialogs/AppDialog";
import {
  APP_DIALOG_PID,
  appDialogSize,
  YES_DELAY_MS,
} from "components/system/Dialogs/AppDialog/functions";
import {
  type AppDialogKind,
  type AppDialogRequest,
} from "components/system/Dialogs/AppDialog/types";
import useAppDialog, {
  type AskAppDialog,
} from "components/system/Dialogs/AppDialog/useAppDialog";
import type * as ProcessContext from "contexts/process";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";


type FakeProcess = {
  appDialog?: AppDialogRequest;
  closing?: boolean;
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
      () => mockProcesses[id] ?? mockEmptyProcess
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

const SAYS = "Paint says:\n\nSave the picture first?";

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
  kind: AppDialogKind,
  more: Partial<AppDialogRequest> = {}
): Promise<jest.Mock> => {
  const answer = jest.fn();

  mockProcesses[APP_DIALOG_PID] = {
    appDialog: {
      answer,
      appName: "Paint",
      icon: "/System/Icons/paint.webp",
      kind,
      message: SAYS,
      signal: new AbortController().signal,
      ...more,
    },
  };
  await mount(<AppDialog id={APP_DIALOG_PID} />);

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

const pressEscape = async (): Promise<void> => {
  act(() => {
    container
      .querySelector("[role=alertdialog], [role=dialog]")
      ?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
      );
  });
  await settle();
};

const unmount = (): void => {
  act(() => root.unmount());
  container.remove();
  Object.keys(mockProcesses).forEach((pid) => delete mockProcesses[pid]);
};

describe("an app's dialogs, drawn by the OS", () => {
  afterEach(() => {
    unmount();
    jest.clearAllMocks();
  });

  describe("the window", () => {
    it("shows the app's message titled with its name and icon, its line breaks kept", async () => {
      await openDialog("alert");

      expect(mockTitle).toHaveBeenCalledWith(APP_DIALOG_PID, "Paint");
      expect(container.querySelector("[role=dialog] p")?.textContent).toBe(
        SAYS
      );
      expect(container.querySelector("img")?.dataset.icon).toBe(
        "/System/Icons/paint.webp"
      );
    });

    it("shows the app's message with OK in focus and no Cancel, OK answering and closing it", async () => {
      const answer = await openDialog("alert");

      expect(document.activeElement).toBe(button("OK"));
      expect(() => button("Cancel")).toThrow('No button "Cancel"');

      await click(button("OK"));

      expect(answer.mock.calls).toStrictEqual([[{ ok: true }]]);
      expect(mockCloseWithTransition).toHaveBeenCalledWith(APP_DIALOG_PID);
    });

    it("asks the app's question with OK in focus: OK yes, Cancel and Escape no", async () => {
      const yes = await openDialog("confirm");

      expect(document.activeElement).toBe(button("OK"));

      await click(button("OK"));

      expect(yes.mock.calls).toStrictEqual([[{ ok: true }]]);

      unmount();

      const no = await openDialog("confirm");

      await click(button("Cancel"));

      expect(no.mock.calls).toStrictEqual([[{ ok: false }]]);

      unmount();

      const escaped = await openDialog("confirm");

      await pressEscape();

      expect(escaped.mock.calls).toStrictEqual([[{ ok: false }]]);
    });

    it("asks for text with the field in focus, its default selected, and answers what was typed on Enter", async () => {
      const answer = await openDialog("prompt", { defaultValue: "picture" });
      const field = container.querySelector("input");

      expect(field?.value).toBe("picture");
      expect(document.activeElement).toBe(field);
      expect([field?.selectionStart, field?.selectionEnd]).toStrictEqual([
        0,
        "picture".length,
      ]);

      act(() => {
        if (field) field.value = "holiday";
        field?.form?.requestSubmit();
      });
      await settle();

      expect(answer.mock.calls).toStrictEqual([
        [{ ok: true, value: "holiday" }],
      ]);
    });

    it("answers a prompt's Cancel with no text", async () => {
      const answer = await openDialog("prompt");

      await click(button("Cancel"));

      expect(answer.mock.calls).toStrictEqual([[{ ok: false }]]);
    });

    it("asks a question of the OS's with its yes named, off for a moment, and Cancel in focus", async () => {
      const onYes = jest.fn();
      const answer = await openDialog("question", {
        message: "Paint wants to open a link to: example.com",
        onYes,
        yes: "Open",
      });

      expect(document.activeElement).toBe(button("Cancel"));
      expect(button("Open").disabled).toBe(true);

      await click(button("Open"));

      expect([onYes.mock.calls, answer.mock.calls]).toStrictEqual([[], []]);

      await settle(YES_DELAY_MS / 2);
      await click(button("Open"));

      expect(onYes).toHaveBeenCalledTimes(1);
      expect(answer.mock.calls).toStrictEqual([[{ ok: true }]]);
    });

    it("goes, answering no, when the dialog is taken back (the app's window went)", async () => {
      const dialog = new AbortController();
      const answer = await openDialog("confirm", { signal: dialog.signal });

      act(() => dialog.abort());
      await settle();

      expect(mockCloseWithTransition).toHaveBeenCalledWith(APP_DIALOG_PID);
      expect(answer.mock.calls).toStrictEqual([[{ ok: false }]]);
    });

    it("closes at once when opened without a request", async () => {
      mockProcesses[APP_DIALOG_PID] = {};
      await mount(<AppDialog id={APP_DIALOG_PID} />);

      expect(mockCloseWithTransition).toHaveBeenCalledWith(APP_DIALOG_PID);
    });
  });

  describe("its size", () => {
    it("is as tall as its words need, up to a bound, a prompt's field besides", () => {
      const short = appDialogSize("Done", "alert");
      const longer = appDialogSize("A line\n".repeat(6), "alert");
      const longest = appDialogSize("x".repeat(2000), "alert");

      expect(short.width).toBe(440);
      expect(longer.height).toBeGreaterThan(short.height);
      expect(longest.height).toBe(
        appDialogSize("x".repeat(5000), "alert").height
      );
      expect(appDialogSize("Done", "prompt").height).toBeGreaterThan(
        short.height
      );
    });
  });

  describe("asking it", () => {
    let ask: AskAppDialog;

    const Asker: FC = () => {
      const current = useAppDialog();

      useEffect(() => {
        ask = current;
      }, [current]);

      return <span hidden />;
    };

    it("opens the window with the request at the size its words need, and resolves with its first answer, giving the app the front back once", async () => {
      await mount(<Asker />);

      const returnFocus = jest.fn();
      const { signal } = new AbortController();
      const answered = ask(
        {
          appName: "Paint",
          icon: "/System/Icons/paint.webp",
          kind: "prompt",
          message: SAYS,
          signal,
        },
        returnFocus
      );
      const [pid, args, icon] = mockOpen.mock.calls[0];

      args?.appDialog?.answer({ ok: true, value: "a" });
      args?.appDialog?.answer({ ok: false });

      await expect(answered).resolves.toStrictEqual({ ok: true, value: "a" });
      expect([pid, icon]).toStrictEqual([
        APP_DIALOG_PID,
        "/System/Icons/paint.webp",
      ]);
      expect(args?.appDialog).toMatchObject({ kind: "prompt", message: SAYS });
      expect(args).toMatchObject({
        defaultSize: appDialogSize(SAYS, "prompt"),
      });
      expect(returnFocus).toHaveBeenCalledTimes(1);
    });

    it("answers no when the dialog is taken back, opening nothing for one taken back already, and leaves the front where it is", async () => {
      await mount(<Asker />);

      const returnFocus = jest.fn();
      const dialog = new AbortController();
      const question = {
        appName: "Paint",
        kind: "confirm" as const,
        message: SAYS,
        signal: dialog.signal,
      };
      const answered = ask(question, returnFocus);
      const [, args] = mockOpen.mock.calls[0];

      dialog.abort();
      args?.appDialog?.answer({ ok: false });

      await expect(answered).resolves.toStrictEqual({ ok: false });
      await expect(ask(question, returnFocus)).resolves.toStrictEqual({
        ok: false,
      });
      expect(mockOpen).toHaveBeenCalledTimes(1);
      expect(returnFocus).not.toHaveBeenCalled();
    });
  });
});
