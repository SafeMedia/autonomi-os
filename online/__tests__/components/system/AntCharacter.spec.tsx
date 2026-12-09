import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import type * as UseOpenUploadsModule from "components/apps/Uploads/useOpenUploads";
import Ant, { BUBBLE_STORAGE_KEY, SLEEP_AFTER_MS } from "components/system/Ant";
import {
  noteAntQuestion,
  resetAntActivity,
  setAntPanelOpen,
  setAntPhase,
} from "components/system/Ant/activity";
import { ANT_COLORS } from "components/system/Ant/AntFigure";
import {
  ANT_LABEL,
  ASK_ANT_LABEL,
  BUBBLE_NOTE,
  NOT_NOW_LABEL,
} from "components/system/Ant/constants";
import Corner from "components/system/Desktop/Corner";
import type * as ProcessContext from "contexts/process";
import { type Processes } from "contexts/process/types";
import type * as SessionContext from "contexts/session";
import { useShowAI } from "hooks/useWindowAI";
import defaultTheme from "styles/defaultTheme";
import { OPEN_ANT_EVENT, TOGGLE_ANT_EVENT } from "utils/assistant/askAnt";
import { AI_WINDOW_ID, TASKBAR_HEIGHT } from "utils/constants";
import { loadSettings, resetSettings } from "utils/settings";


const mockProcesses: { current: Processes } = { current: {} };
const mockStack: { current: string[] } = { current: [] };
const mockAiEnabled: { current?: boolean } = {};

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcesses: () => mockProcesses.current,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useAiEnabled: () => mockAiEnabled.current,
  useForegroundId: () => "",
  useStackOrder: () => mockStack.current,
}));
jest.mock<Partial<typeof UseOpenUploadsModule>>(
  "components/apps/Uploads/useOpenUploads",
  () => ({ __esModule: true, default: () => jest.fn() })
);

let container: HTMLDivElement;
let root: Root;

const render = (element: React.JSX.Element = <Ant />): void => {
  act(() =>
    root.render(<ThemeProvider theme={defaultTheme}>{element}</ThemeProvider>)
  );
};

const antButton = (): HTMLButtonElement | null =>
  container.querySelector<HTMLButtonElement>(
    `button[aria-label="${ANT_LABEL}"]`
  );

const wrapper = (): HTMLElement =>
  container.querySelector<HTMLElement>("[data-ant]") as HTMLElement;

const pose = (): string | undefined => antButton()?.dataset.pose;

const fire = (target: EventTarget, event: Event): void => {
  act(() => {
    target.dispatchEvent(event);
  });
};

const wait = (ms: number): void => {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
};

const pointerAt = (x: number, y: number): void =>
  fire(window, new MouseEvent("pointermove", { clientX: x, clientY: y }));

const pageCss = (): string =>
  [...document.querySelectorAll("style")]
    .map(({ textContent }) => textContent ?? "")
    .join("");

const withoutBlocks = (css: string, start: RegExp): string => {
  let rest = css;
  let found = start.exec(rest);

  while (found) {
    const open = rest.indexOf("{", found.index);
    let depth = 0;
    let end = open;

    for (; end < rest.length; end += 1) {
      if (rest[end] === "{") depth += 1;
      else if (rest[end] === "}") {
        depth -= 1;

        if (depth === 0) break;
      }
    }

    rest = `${rest.slice(0, found.index)}${rest.slice(end + 1)}`;
    found = start.exec(rest);
  }

  return rest;
};

const luminance = (hex: string): number => {
  const digits = hex.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3").slice(1);
  const [red, green, blue] = [0, 2, 4].map((at) => {
    const value = Number.parseInt(digits.slice(at, at + 2), 16) / 255;

    return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrast = (first: string, second: string): number => {
  const [lighter, darker] = [luminance(first), luminance(second)].sort(
    (a, b) => b - a
  );

  return (lighter + 0.05) / (darker + 0.05);
};

const corner = (): CSSStyleDeclaration =>
  getComputedStyle(
    container.querySelector("section[aria-live]")?.parentElement as HTMLElement
  );

const shown = (): string | undefined =>
  container.querySelector<HTMLElement>("[data-shown]")?.dataset.shown;

const bubble = (): HTMLElement | null =>
  container.querySelector<HTMLElement>("[role=tooltip]");

const pointAt = (): void =>
  fire(wrapper(), new MouseEvent("mouseover", { bubbles: true }));

const pointAway = (): void =>
  fire(
    wrapper(),
    new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body })
  );

const bubbleButton = (name: string): HTMLButtonElement | undefined =>
  [...(bubble()?.querySelectorAll("button") ?? [])].find(
    ({ textContent }) => textContent === name
  );

const dbViewerInFront = (): void => {
  mockStack.current = ["DBViewer__/Users/Public/Documents/trips.sqlite"];
  mockProcesses.current = {
    "DBViewer__/Users/Public/Documents/trips.sqlite": {
      title: "DBViewer",
      url: "/Users/Public/Documents/trips.sqlite",
    } as Processes[string],
  };
};

const ShowAIProbe = (): React.JSX.Element => (
  <i data-shown={String(useShowAI())} />
);

describe("the ant on the desktop", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockProcesses.current = {};
    mockStack.current = [];
    delete mockAiEnabled.current;
    sessionStorage.clear();
    act(() => loadSettings({}));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    act(() => {
      resetSettings();
      resetAntActivity();
    });
    jest.useRealTimers();
  });

  describe("as drawn", () => {
    it("is a button named Ant, your helper, our own ant: three body parts, six legs, two antennae, an eye and an amber band", () => {
      render();

      const figure = antButton()?.querySelector("svg");

      expect(antButton()?.type).toBe("button");
      expect(figure?.getAttribute("aria-hidden")).toBe("true");
      expect(
        [".abdomen", ".thorax", ".head circle"].map(
          (part) => figure?.querySelectorAll(part).length
        )
      ).toStrictEqual([1, 1, 2]);
      expect(figure?.querySelectorAll(".legs path")).toHaveLength(6);
      expect(figure?.querySelectorAll(".antenna")).toHaveLength(2);
    });

    it("has an amber band and a white eye that stand out from its body", () => {
      expect(contrast(ANT_COLORS.band, ANT_COLORS.body)).toBeGreaterThan(4.5);
      expect(contrast(ANT_COLORS.eye, ANT_COLORS.body)).toBeGreaterThan(4.5);
    });

    it("stands at the desktop's bottom right above the taskbar, 56 px tall, above the windows and under the notices", () => {
      render();

      expect(getComputedStyle(wrapper())).toMatchObject({
        bottom: `${TASKBAR_HEIGHT + 12}px`,
        height: "56px",
        left: "auto",
        position: "absolute",
        right: "16px",
        zIndex: "8500",
      });
    });

    it("stands at the bottom left where the user puts it, and is not drawn where Ant is a taskbar button only", () => {
      act(() => loadSettings({ antPlace: "left" }));
      render();

      const left = getComputedStyle(wrapper());

      act(() => loadSettings({ antPlace: "taskbar" }));

      expect([left.left, left.right]).toStrictEqual(["16px", "auto"]);
      expect(antButton()).toBeNull();
    });

    it("is not drawn while Ant is off, nor before the settings are read", () => {
      act(() => resetSettings());
      render();

      const unread = antButton();

      act(() => loadSettings({ antOn: false }));

      const off = antButton();

      act(() => loadSettings({}));

      expect(unread).toBeNull();
      expect(off).toBeNull();
      expect(antButton()).not.toBeNull();
    });

    it("is not drawn over one of the OS's dialogs, unless it is minimized", () => {
      mockProcesses.current = {
        AutonomiPrice__1: { dialogProcess: true } as Processes[string],
        DBViewer: {} as Processes[string],
      };
      render();

      const underDialog = antButton();

      mockProcesses.current = {
        AutonomiPrice__1: {
          dialogProcess: true,
          minimized: true,
        } as Processes[string],
      };
      render();

      expect(underDialog).toBeNull();
      expect(antButton()).not.toBeNull();
    });
  });

  describe("as a button", () => {
    it("opens and closes Ant's panel as the taskbar's button does, and says whether it is open", () => {
      const toggled = jest.fn();

      window.addEventListener(TOGGLE_ANT_EVENT, toggled);
      render();

      const closed = antButton()?.getAttribute("aria-expanded");

      act(() => antButton()?.click());
      act(() => setAntPanelOpen(true));
      window.removeEventListener(TOGGLE_ANT_EVENT, toggled);

      expect(closed).toBe("false");
      expect(toggled).toHaveBeenCalledTimes(1);
      expect(antButton()?.getAttribute("aria-expanded")).toBe("true");
      expect(antButton()?.getAttribute("aria-controls")).toBe(AI_WINDOW_ID);
      expect(antButton()?.getAttribute("aria-haspopup")).toBe("dialog");
    });

    it("takes no focus by itself, awake or asleep", () => {
      const before = document.activeElement;

      render();
      wait(SLEEP_AFTER_MS + 1000);
      act(() => noteAntQuestion());

      expect(document.activeElement).toBe(before);
    });
  });

  describe("its poses", () => {
    it("rests at first, waves while pointed at or focused, thinks an answer out and tells it", () => {
      render();

      const seen = [pose()];

      fire(wrapper(), new MouseEvent("mouseover", { bubbles: true }));
      seen.push(pose());
      act(() => noteAntQuestion());
      seen.push(pose());
      act(() => setAntPhase("talking"));
      seen.push(pose());
      act(() => setAntPhase("idle"));
      seen.push(pose());
      fire(
        wrapper(),
        new MouseEvent("mouseout", {
          bubbles: true,
          relatedTarget: document.body,
        })
      );
      seen.push(pose());
      act(() => antButton()?.focus());
      seen.push(pose());
      act(() => antButton()?.blur());

      expect(seen).toStrictEqual([
        "idle",
        "wave",
        "think",
        "talk",
        "wave",
        "idle",
        "wave",
      ]);
      expect(pose()).toBe("idle");
    });

    it("falls asleep five minutes after the page opened or the last question; the pointer coming near wakes it, one far away does not", () => {
      render();
      wait(SLEEP_AFTER_MS - 1000);

      const before = pose();

      wait(1000);

      const asleep = pose();

      pointerAt(600, 600);

      const far = pose();

      pointerAt(40, 50);

      expect([before, asleep, far]).toStrictEqual(["idle", "sleep", "sleep"]);
      expect(pose()).toBe("idle");
    });

    it("is woken by a question, and sleeps again five minutes after it", () => {
      render();
      wait(SLEEP_AFTER_MS);

      const asleep = pose();

      wait(60_000);
      act(() => noteAntQuestion());

      const thinking = pose();

      act(() => setAntPhase("idle"));
      wait(SLEEP_AFTER_MS - 1000);

      const awake = pose();

      wait(1000);

      expect([asleep, thinking, awake]).toStrictEqual([
        "sleep",
        "think",
        "idle",
      ]);
      expect(pose()).toBe("sleep");
    });

    it("sleeps five minutes after a long answer ends, not after its question", () => {
      render();
      act(() => noteAntQuestion());
      act(() => setAntPhase("talking"));
      wait(SLEEP_AFTER_MS + 60_000);

      const talking = pose();

      act(() => setAntPhase("idle"));
      wait(SLEEP_AFTER_MS - 1000);

      const awake = pose();

      wait(1000);

      expect([talking, awake]).toStrictEqual(["talk", "idle"]);
      expect(pose()).toBe("sleep");
    });

    it("is woken by a look at it: pointed at or focused", () => {
      render();
      wait(SLEEP_AFTER_MS);
      act(() => antButton()?.focus());

      const focused = pose();

      act(() => antButton()?.blur());

      expect(focused).toBe("wave");
      expect(pose()).toBe("idle");
    });

    it("moves nothing with reduced motion: every animation, transition and pose is inside prefers-reduced-motion: no-preference", () => {
      render();

      const generated = [...wrapper().classList].find(
        (name) => !name.startsWith("sc-")
      );
      const css = pageCss();
      const still = withoutBlocks(
        withoutBlocks(
          css,
          /@media\s*\(prefers-reduced-motion:\s*no-preference\)/
        ),
        /@keyframes\s/
      );
      const antRules = still
        .split("}")
        .filter((rule) => generated && rule.includes(generated));

      expect(generated).toBeDefined();
      expect(css).toMatch(
        /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[^@]*animation:\s*ant-twitch/
      );
      expect(antRules.length).toBeGreaterThan(3);
      expect(
        antRules.filter((rule) =>
          /[{;]\s*(?:animation|transition|transform)\s*:/.test(rule)
        )
      ).toStrictEqual([]);
    });
  });

  describe("its bubble", () => {
    it("shows while the ant is pointed at, its panel closed: what is in front, this OS or Autonomi, with Ask Ant and Not now", () => {
      dbViewerInFront();
      render();

      const before = bubble();

      pointAt();

      expect(before).toBeNull();
      expect(
        [...(bubble()?.querySelectorAll("p") ?? [])].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual([
        "Ask me about trips.sqlite, this OS or Autonomi.",
        BUBBLE_NOTE,
      ]);
      expect(antButton()?.getAttribute("aria-describedby")).toBe(bubble()?.id);
      expect(
        [...(bubble()?.querySelectorAll("button") ?? [])].map(
          ({ textContent }) => textContent
        )
      ).toStrictEqual([ASK_ANT_LABEL, NOT_NOW_LABEL]);
    });

    it("shows while the ant is focused, and asks about this OS or Autonomi alone with nothing in front or the About chip off", () => {
      render();
      act(() => antButton()?.focus());

      const alone = bubble()?.querySelector("p")?.textContent;

      act(() => antButton()?.blur());
      dbViewerInFront();
      act(() => loadSettings({ antChip: false }));
      act(() => antButton()?.focus());

      expect(alone).toBe("Ask me about this OS or Autonomi.");
      expect(bubble()?.querySelector("p")?.textContent).toBe(alone);
    });

    it("goes at Escape until the ant is pointed at or focused anew, and away with the pointer", () => {
      render();
      act(() => antButton()?.focus());
      fire(
        antButton() as HTMLButtonElement,
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
      );

      const escaped = bubble();

      act(() => antButton()?.blur());
      act(() => antButton()?.focus());

      const focusedAnew = bubble();

      act(() => antButton()?.blur());
      pointAt();
      pointAway();

      expect(escaped).toBeNull();
      expect(focusedAnew).not.toBeNull();
      expect(bubble()).toBeNull();
    });

    it("gives the focus back to the ant at Escape on one of its buttons", () => {
      render();
      act(() => antButton()?.focus());
      act(() => bubbleButton(ASK_ANT_LABEL)?.focus());
      fire(
        bubbleButton(ASK_ANT_LABEL) as HTMLButtonElement,
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
      );

      expect(bubble()).toBeNull();
      expect(document.activeElement).toBe(antButton());
    });

    it("opens the panel at Ask Ant", () => {
      const opened = jest.fn();

      window.addEventListener(OPEN_ANT_EVENT, opened);
      render();
      pointAt();
      act(() => bubbleButton(ASK_ANT_LABEL)?.click());
      window.removeEventListener(OPEN_ANT_EVENT, opened);

      expect(opened).toHaveBeenCalledTimes(1);
    });

    it("comes no more after Not now in this tab's session, even once the ant is drawn anew, the ant keeping the focus", () => {
      render();
      pointAt();
      act(() => bubbleButton(NOT_NOW_LABEL)?.click());

      const focusedAfter = document.activeElement === antButton();

      pointAway();
      pointAt();

      const pointedAgain = bubble();

      act(() => root.unmount());
      root = createRoot(container);
      render();
      pointAt();

      expect(focusedAfter).toBe(true);
      expect(pointedAgain).toBeNull();
      expect(bubble()).toBeNull();
      expect(sessionStorage.getItem(BUBBLE_STORAGE_KEY)).toBe("not-now");
    });

    it("is not shown while the panel is open", () => {
      render();
      act(() => setAntPanelOpen(true));
      pointAt();

      expect(bubble()).toBeNull();
    });
  });

  describe("beside the taskbar and the notices", () => {
    it("has the notices' corner stand above it at the bottom right, and in its own place otherwise", () => {
      render(<Corner />);

      const aboveAnt = corner().bottom;

      act(() => loadSettings({ antPlace: "left" }));

      const besideAnt = corner().bottom;

      act(() => loadSettings({ antOn: false }));

      expect([aboveAnt, besideAnt]).toStrictEqual([
        `${TASKBAR_HEIGHT + 12 + 64}px`,
        `${TASKBAR_HEIGHT + 12}px`,
      ]);
      expect(corner().bottom).toBe(`${TASKBAR_HEIGHT + 12}px`);
    });

    it("leaves the taskbar's Ant button to the user while Ant is on the desktop, shows it where Ant is a taskbar button only, and shows none while Ant is off", () => {
      const seen: (string | undefined)[] = [];

      render(<ShowAIProbe />);
      seen.push(shown());
      mockAiEnabled.current = true;
      render(<ShowAIProbe key="on" />);
      seen.push(shown());
      mockAiEnabled.current = false;
      act(() => loadSettings({ antPlace: "taskbar" }));
      render(<ShowAIProbe key="taskbar" />);
      seen.push(shown());
      act(() => loadSettings({ antOn: false, antPlace: "taskbar" }));
      seen.push(shown());

      act(() => resetSettings());
      mockAiEnabled.current = true;
      render(<ShowAIProbe key="unread" />);

      expect(seen).toStrictEqual(["false", "true", "true", "false"]);
      expect(shown()).toBe("false");
    });
  });
});
