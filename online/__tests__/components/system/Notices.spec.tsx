import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import Notices from "components/system/Notices";
import {
  endNotice,
  getNotices,
  NOTICE_RESUME_MS,
  NOTICE_TIMEOUT_MS,
  showNotice,
  updateNotice,
} from "components/system/Notices/functions";
import { type NoticeRequest } from "components/system/Notices/types";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";


jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

let container: HTMLDivElement;
let root: Root;
let outside: HTMLInputElement;

const show = (request: NoticeRequest): boolean => {
  let shown = false;

  act(() => {
    shown = showNotice(request);
  });

  return shown;
};

const region = (): HTMLElement | null =>
  container.querySelector("section[aria-live]");

const notices = (): HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>(".notice"),
];

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) =>
      element.textContent === label ||
      element.getAttribute("aria-label") === label
  );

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

const paint = (onEnd = jest.fn(), onClick = jest.fn()): NoticeRequest => ({
  action: { label: "Change limit", onClick },
  icon: "/System/Icons/paint.webp",
  id: "storage-full:paint",
  onEnd,
  text: "Paint is using 50 MB of 50 MB and cannot save more.",
  title: "Storage for Paint is full",
});

describe("the OS's notices", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    outside = document.createElement("input");
    document.body.append(outside);
    outside.focus();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <ThemeProvider theme={defaultTheme}>
          <Notices />
        </ThemeProvider>
      );
    });
  });

  afterEach(() => {
    act(() => {
      getNotices().forEach(({ id }) => endNotice(id, "closed"));
      root.unmount();
    });
    container.remove();
    outside.remove();
    jest.useRealTimers();
  });

  it("has its polite region before any notice comes, empty", () => {
    expect({
      label: region()?.getAttribute("aria-label"),
      live: region()?.getAttribute("aria-live"),
      notices: notices().length,
    }).toStrictEqual({ label: "Notifications", live: "polite", notices: 0 });
  });

  it("shows a notice in that region, named by its title, without taking the focus", () => {
    show(paint());

    const [notice] = notices();
    const by = (attribute: string): string | undefined =>
      document.querySelector(`[id="${notice.getAttribute(attribute) ?? ""}"]`)
        ?.textContent ?? undefined;

    expect({
      buttons: [...notice.querySelectorAll("button")].map(
        (element) => element.textContent || element.getAttribute("aria-label")
      ),
      described: by("aria-describedby"),
      icon: notice.querySelector("img")?.dataset.icon,
      inRegion: region()?.contains(notice),
      labelled: by("aria-labelledby"),
      role: notice.getAttribute("role"),
    }).toStrictEqual({
      buttons: ["Change limit", "Close"],
      described: "Paint is using 50 MB of 50 MB and cannot save more.",
      icon: "/System/Icons/paint.webp",
      inRegion: true,
      labelled: "Storage for Paint is full",
      role: "group",
    });
    expect(document.activeElement).toBe(outside);
  });

  it("keeps the focus and the front where they are when it is pressed", () => {
    const endOfClick = jest.fn();

    show(paint());
    window.addEventListener("click", endOfClick);

    try {
      const pressed = fire(
        button("Close"),
        new MouseEvent("mousedown", { bubbles: true, cancelable: true })
      );
      const textPressed = fire(
        notices()[0].querySelector("p") as Element,
        new MouseEvent("mousedown", { bubbles: true, cancelable: true })
      );

      click(notices()[0].querySelector("p") as Element);
      click(button("Change limit"));

      expect({
        endOfClick: endOfClick.mock.calls.length,
        focused: document.activeElement === outside,
        pressed,
        textPressed,
      }).toStrictEqual({
        endOfClick: 0,
        focused: true,
        pressed: false,
        textPressed: false,
      });
    } finally {
      window.removeEventListener("click", endOfClick);
    }
  });

  it("shows one notice per id at a time", () => {
    expect([show(paint()), show(paint())]).toStrictEqual([true, false]);
    expect(notices()).toHaveLength(1);
  });

  it("goes by itself after 15 seconds", () => {
    const onEnd = jest.fn();

    show(paint(onEnd));
    wait(NOTICE_TIMEOUT_MS - 1);

    const before = notices().length;

    wait(1);

    expect({ after: notices().length, before }).toStrictEqual({
      after: 0,
      before: 1,
    });
    expect(onEnd.mock.calls).toStrictEqual([["timeout"]]);
    expect(NOTICE_TIMEOUT_MS).toBe(15_000);
  });

  it("asked to stay, stays until it is ended: no time ends it", () => {
    const onEnd = jest.fn();

    show({ ...paint(onEnd), persistent: true });
    wait(100 * NOTICE_TIMEOUT_MS);

    const after = notices().length;

    act(() => endNotice("storage-full:paint", "replaced"));

    expect({ after, ended: notices().length }).toStrictEqual({
      after: 1,
      ended: 0,
    });
    expect(onEnd.mock.calls).toStrictEqual([["replaced"]]);
  });

  it("changes in place as what it tells of goes on, its words and its bar, still the one notice", () => {
    const onEnd = jest.fn();

    show({ ...paint(onEnd), persistent: true, progress: 0.25 });

    let changed = false;

    act(() => {
      changed = updateNotice("storage-full:paint", {
        progress: 0.75,
        text: "Downloading 2 of 2: two.mp3",
      });
    });

    const bar = container.querySelector("progress");

    expect([changed, notices().length, bar?.value]).toStrictEqual([
      true,
      1,
      0.75,
    ]);
    expect(notices()[0].textContent).toContain("Downloading 2 of 2: two.mp3");
    expect(updateNotice("not-on-show", { text: "x" })).toBe(false);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("replaced under its id (the same thing again), has its full time again", () => {
    show(paint());
    wait(NOTICE_TIMEOUT_MS - 1000);
    act(() => {
      endNotice("storage-full:paint", "replaced");
      showNotice({ ...paint(), text: "Paint is using 51 MB of 50 MB." });
    });
    wait(NOTICE_TIMEOUT_MS - 1);

    const justBefore = notices().map(({ textContent }) => textContent);

    wait(1);

    expect(justBefore).toHaveLength(1);
    expect(justBefore[0]).toContain("Paint is using 51 MB of 50 MB.");
    expect(notices()).toHaveLength(0);
  });

  it("stays while the pointer is on it, then keeps what was left of its time", () => {
    const onEnd = jest.fn();

    show(paint(onEnd));
    wait(10_000);
    fire(
      notices()[0],
      new MouseEvent("pointerover", { bubbles: true, relatedTarget: outside })
    );
    wait(60_000);

    const whilePointed = notices().length;

    fire(
      notices()[0],
      new MouseEvent("pointerout", { bubbles: true, relatedTarget: outside })
    );
    wait(4999);

    const leftAt4999 = notices().length;

    wait(1);

    expect({ gone: notices().length, leftAt4999, whilePointed }).toStrictEqual({
      gone: 0,
      leftAt4999: 1,
      whilePointed: 1,
    });
    expect(onEnd.mock.calls).toStrictEqual([["timeout"]]);
  });

  it("stays while the focus is in it, then has at least 3 seconds", () => {
    show(paint());
    wait(14_000);
    act(() => button("Close").focus());
    wait(60_000);

    const whileFocused = notices().length;

    act(() => outside.focus());
    wait(NOTICE_RESUME_MS - 1);

    const justBefore = notices().length;

    wait(1);

    expect({
      gone: notices().length,
      justBefore,
      whileFocused,
    }).toStrictEqual({ gone: 0, justBefore: 1, whileFocused: 1 });
  });

  it("goes with its close button, and Escape gives a focus the keyboard brought in back", () => {
    const onEnd = jest.fn();

    show(paint(onEnd));
    click(button("Close"));
    show({ ...paint(onEnd), id: "storage-full:vim" });
    act(() => button("Close").focus());
    fire(
      button("Close"),
      new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
    );

    expect({
      ends: onEnd.mock.calls,
      focusBack: document.activeElement === outside,
      left: notices().length,
    }).toStrictEqual({
      ends: [["closed"], ["closed"]],
      focusBack: true,
      left: 0,
    });
  });

  it("does what its button says once, and goes", () => {
    const onEnd = jest.fn();
    const onClick = jest.fn();

    show(paint(onEnd, onClick));
    click(button("Change limit"));

    expect({
      clicked: onClick.mock.calls.length,
      ends: onEnd.mock.calls,
      left: notices().length,
    }).toStrictEqual({ clicked: 1, ends: [["action"]], left: 0 });
  });

  it("can have a second button, beside the first, for the other answer: it does what it says once, and goes", () => {
    const onEnd = jest.fn();
    const yes = jest.fn();
    const no = jest.fn();

    show({
      action: { label: "Yes, ask me", onClick: yes },
      id: "question",
      onEnd,
      secondAction: { label: "No, I'll batch", onClick: no },
      title: "Upload files as you change them?",
    });

    const labels = [...notices()[0].querySelectorAll("button")].map(
      (element) => element.textContent || element.getAttribute("aria-label")
    );

    click(button("No, I'll batch"));

    const ended = {
      ends: onEnd.mock.calls,
      left: notices().length,
      no: no.mock.calls.length,
      yes: yes.mock.calls.length,
    };

    show({
      id: "only",
      secondAction: { label: "Later", onClick: no },
      title: "Only a second button",
    });

    expect(labels).toStrictEqual(["Yes, ask me", "No, I'll batch", "Close"]);
    expect(ended).toStrictEqual({ ends: [["action"]], left: 0, no: 1, yes: 0 });
    expect(button("Later").className).toBe("action second");
  });

  it("logs an owner that fails to hear that its notice went", () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockReturnValue(undefined);

    try {
      show(
        paint(
          jest.fn(() => {
            throw new Error("gone");
          })
        )
      );
      click(button("Close"));

      expect(notices()).toHaveLength(0);
      expect(consoleError).toHaveBeenCalledWith(
        "[storage-full:paint] notice end not handled",
        expect.any(Error)
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
