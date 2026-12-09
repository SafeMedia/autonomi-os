import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import StyledAutoTube from "apps/autotube/StyledAutoTube";
import { type Theme, THEME_TOKENS } from "apps/autotube/theme";


const HOVERED = "data-hovered";
const ACCENT = "var(--at-accent)";
const ON_ACCENT = "var(--at-on-accent)";
const LIGHTER = "brightness(1.06)";

type Rgba = [number, number, number, number];

let container: HTMLDivElement;
let root: Root;

const styleRules = (): CSSStyleRule[] =>
  [...document.styleSheets]
    .flatMap((sheet) => [...sheet.cssRules])
    .filter((rule): rule is CSSStyleRule => "selectorText" in rule);

const selectorsOf = (list: string): string[] => {
  const selectors: string[] = [];
  let depth = 0;
  let start = 0;

  [...list].forEach((character, index) => {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (character === "," && depth === 0) {
      selectors.push(list.slice(start, index).trim());
      start = index + 1;
    }
  });

  return [...selectors, list.slice(start).trim()];
};

const specificity = (selector: string): number[] => {
  let rest = selector.replaceAll(/:not\(([^()]*)\)/g, "$1");
  const take = (pattern: RegExp): number => {
    const found = rest.match(pattern)?.length ?? 0;

    rest = rest.replaceAll(pattern, " ");

    return found;
  };
  const pseudoElements = take(/::[\w-]+/g);
  const attributes = take(/\[[^\]]*\]/g);
  const ids = take(/#[\w-]+/g);
  const classes = take(/\.[\w-]+/g);
  const pseudoClasses = take(/:[\w-]+(?:\([^()]*\))?/g);
  const types = take(/[a-z][\w-]*/gi);

  return [ids, classes + attributes + pseudoClasses, types + pseudoElements];
};

const atLeast = (a: number[], b: number[]): boolean => {
  const differs = a.findIndex((weight, index) => weight !== b[index]);

  return differs === -1 || a[differs] > b[differs];
};

const matches = (element: Element, selector: string): boolean => {
  try {
    return element.matches(selector.replaceAll(":hover", `[${HOVERED}]`));
  } catch {
    return false;
  }
};

const withAncestors = (element: Element): Element[] =>
  element.parentElement
    ? [element, ...withAncestors(element.parentElement)]
    : [element];

const cascaded = (pill: Element, property: string, hovered = true): string => {
  const marked = hovered ? withAncestors(pill) : [];

  marked.forEach((element) => element.setAttribute(HOVERED, ""));

  let winner: { value: string; weight: number[] } | undefined;

  styleRules().forEach((rule) => {
    const value = rule.style.getPropertyValue(property);

    if (!value) return;

    selectorsOf(rule.selectorText)
      .filter((selector) => matches(pill, selector))
      .forEach((selector) => {
        const weight = specificity(selector);

        if (!winner || atLeast(weight, winner.weight)) {
          winner = { value, weight };
        }
      });
  });
  marked.forEach((element) => element.removeAttribute(HOVERED));

  return winner?.value ?? "";
};

const colourOf = (value: string, theme: Theme): Rgba => {
  const token = /^var\((--at-[\w-]+)\)$/.exec(value)?.[1];
  const colour = token ? THEME_TOKENS[theme][token as `--at-${string}`] : value;
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(colour);
  const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(
    colour.replaceAll(/\s/g, "")
  );

  if (hex) {
    return [
      Number.parseInt(hex[1], 16),
      Number.parseInt(hex[2], 16),
      Number.parseInt(hex[3], 16),
      1,
    ];
  }
  if (rgba) {
    return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), Number(rgba[4])];
  }

  throw new Error(`Not a colour of AutoTube's themes: ${value}`);
};

const luminance = ([red, green, blue]: Rgba): number => {
  const [r, g, b] = [red, green, blue].map((channel) => {
    const value = channel / 255;

    return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (text: Rgba, background: Rgba): number => {
  const [lighter, darker] = [luminance(text), luminance(background)].sort(
    (a, b) => b - a
  );

  return (lighter + 0.05) / (darker + 0.05);
};

const pill = (label: string): HTMLButtonElement => {
  const found = [...container.querySelectorAll("button")].find(
    ({ textContent }) => textContent === label
  );

  if (!found) throw new Error(`No pill "${label}"`);

  return found;
};

describe("autoTube's pills under the pointer", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <StyledAutoTube data-theme="light">
          <div className="player">
            <div className="overlay">
              <button className="pill primary" type="button">
                Try again
              </button>
              <button className="pill" type="button">
                Stop
              </button>
            </div>
          </div>
          <div className="watch-actions">
            <button className="pill primary" type="button">
              Upload to Autonomi
            </button>
            <button className="pill" type="button">
              Copy address
            </button>
          </div>
        </StyledAutoTube>
      )
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("keep a primary pill on its accent, a little lighter, its text as it was: on the overlay and on the page", () => {
    const primaries = [pill("Try again"), pill("Upload to Autonomi")];

    expect(
      primaries.map((primary) => [
        cascaded(primary, "background-color"),
        cascaded(primary, "color"),
        cascaded(primary, "filter"),
      ])
    ).toStrictEqual([
      [ACCENT, ON_ACCENT, LIGHTER],
      [ACCENT, ON_ACCENT, LIGHTER],
    ]);
    expect(
      primaries.map((primary) => [
        cascaded(primary, "background-color", false),
        cascaded(primary, "color", false),
      ])
    ).toStrictEqual([
      [ACCENT, ON_ACCENT],
      [ACCENT, ON_ACCENT],
    ]);
  });

  it("keep the overlay's other pills on their own surface, a little lighter (Stop), and the page's as they were", () => {
    expect([
      cascaded(pill("Stop"), "background-color"),
      cascaded(pill("Stop"), "color"),
      cascaded(pill("Stop"), "filter"),
    ]).toStrictEqual(["var(--at-surface-2)", "var(--at-text)", LIGHTER]);
    expect([
      cascaded(pill("Copy address"), "background-color"),
      cascaded(pill("Copy address"), "color"),
    ]).toStrictEqual(["var(--at-border)", "var(--at-text)"]);
  });

  it("leave nothing of the overlay's scrim showing through a pill under the pointer, its text readable, in both themes", () => {
    const shown = (["light", "dark"] as Theme[]).flatMap((theme) =>
      [pill("Try again"), pill("Stop")].map((hovered) => {
        const background = colourOf(
          cascaded(hovered, "background-color"),
          theme
        );

        return {
          alpha: background[3],
          contrast: contrast(
            colourOf(cascaded(hovered, "color"), theme),
            background
          ),
        };
      })
    );

    expect(shown.map(({ alpha }) => alpha)).toStrictEqual([1, 1, 1, 1]);
    expect(
      Math.min(...shown.map(({ contrast: ratio }) => ratio))
    ).toBeGreaterThanOrEqual(4.5);
  });
});
