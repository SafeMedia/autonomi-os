import { isValidElement, type ReactElement } from "react";
import Document from "pages/_document";
import {
  CONNECTIONS_PAGE_POLICY,
  CONNECTIONS_POLICY_SCRIPT,
  PAGE_POLICY_ATTRIBUTE,
  pagePolicyLevel,
  pagePolicyPending,
} from "utils/connectionsPolicy";
import { CONNECTIONS_STORAGE_KEY } from "utils/settings";


type ElementWithChildren = ReactElement<{
  children?: unknown;
  dangerouslySetInnerHTML?: { __html: string };
}>;

const POLICY_SELECTOR = 'meta[http-equiv="Content-Security-Policy"]';

const loadWith = (kept?: string): void => {
  if (kept === undefined) localStorage.removeItem(CONNECTIONS_STORAGE_KEY);
  else localStorage.setItem(CONNECTIONS_STORAGE_KEY, kept);

  const script = document.createElement("script");

  script.textContent = CONNECTIONS_POLICY_SCRIPT;
  document.head.append(script);
};

const policies = (): HTMLMetaElement[] => [
  ...document.querySelectorAll<HTMLMetaElement>(POLICY_SELECTOR),
];

const directives = (policy: string): Record<string, string[]> =>
  Object.fromEntries(
    policy.split("; ").map((directive) => {
      const [name, ...sources] = directive.split(" ");

      return [name, sources];
    })
  );

const childrenOf = (element: unknown): unknown[] =>
  isValidElement(element)
    ? [(element as ElementWithChildren).props.children].flat()
    : [];

describe("the OS page's own network policy", () => {
  afterEach(() => {
    document.head.replaceChildren();
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it("is written by the page's first script under autonomi and none, in the head, marked with the level", () => {
    loadWith("autonomi");

    const [autonomi] = policies();
    const inHead = autonomi.parentElement === document.head;

    document.head.replaceChildren();
    loadWith("none");

    const [none] = policies();

    expect(inHead).toBe(true);
    expect([autonomi.content, none.content]).toStrictEqual([
      CONNECTIONS_PAGE_POLICY,
      CONNECTIONS_PAGE_POLICY,
    ]);
    expect([
      autonomi.getAttribute(PAGE_POLICY_ATTRIBUTE),
      none.getAttribute(PAGE_POLICY_ATTRIBUTE),
    ]).toStrictEqual(["autonomi", "none"]);
    expect(policies()).toHaveLength(1);
  });

  it("is not written under all, with no level kept, with anything else kept, or where storage cannot be read", () => {
    loadWith("all");
    loadWith();
    loadWith("everything");
    loadWith("__proto__");

    const written = policies().length;

    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    loadWith("none");

    expect(written).toBe(0);
    expect(policies()).toHaveLength(0);
    expect(document.head.querySelectorAll("meta")).toHaveLength(0);
  });

  it("forbids other origins in every kind of load, and nothing of the page's own", () => {
    const policy = directives(CONNECTIONS_PAGE_POLICY);
    const local = ["'self'", "blob:", "data:"];

    expect(Object.keys(policy).sort()).toStrictEqual(
      [
        "child-src",
        "connect-src",
        "default-src",
        "font-src",
        "frame-src",
        "img-src",
        "manifest-src",
        "media-src",
        "object-src",
        "script-src",
        "style-src",
        "worker-src",
      ].sort()
    );
    expect(
      Object.entries(policy)
        .filter(([name]) => !["script-src", "style-src"].includes(name))
        .every(([, sources]) => sources.join(" ") === local.join(" "))
    ).toBe(true);
    expect(policy["script-src"]).toStrictEqual([
      "'self'",
      "'unsafe-inline'",
      "'unsafe-eval'",
      "'wasm-unsafe-eval'",
      "blob:",
      "data:",
    ]);
    expect(policy["style-src"]).toStrictEqual([
      "'self'",
      "'unsafe-inline'",
      "blob:",
      "data:",
    ]);
  });

  it("says which level the page was given its policy for, and whether another level waits for the next load", () => {
    const atAll = pagePolicyLevel();
    const allPending = (["all", "autonomi", "none"] as const).map((level) =>
      pagePolicyPending(level)
    );

    loadWith("none");

    const atNone = pagePolicyLevel();
    const nonePending = (["all", "autonomi", "none"] as const).map((level) =>
      pagePolicyPending(level)
    );

    expect([atAll, atNone]).toStrictEqual(["all", "none"]);
    expect(allPending).toStrictEqual([false, true, true]);
    expect(nonePending).toStrictEqual([true, false, false]);
  });

  it("is the first script the document's head holds", () => {
    const html = new Document(
      {} as ConstructorParameters<typeof Document>[0]
    ).render() as ElementWithChildren;
    const [head] = childrenOf(html);
    const [first] = childrenOf(head) as ElementWithChildren[];

    expect(first.type).toBe("script");
    expect(first.props.dangerouslySetInnerHTML?.__html).toBe(
      CONNECTIONS_POLICY_SCRIPT
    );
  });
});
