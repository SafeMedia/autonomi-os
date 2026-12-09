import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { historyKey } from "components/apps/AutonomiBrowser/functions";
import type * as ProcessContext from "contexts/process";
import useHistory from "hooks/useHistory";


type KeyOf = Parameters<typeof useHistory>[2];
type WindowProps = { keyOf?: KeyOf; url: string };

const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";
const OTHER =
  "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a";

let root: Root;
let container: HTMLDivElement;
let keyOf: KeyOf;
let latest: ReturnType<typeof useHistory>;

const HistoryOf: FC<WindowProps> = ({ keyOf: key, url }) => {
  const history = useHistory(url, "Browser", key);

  useEffect(() => {
    latest = history;
  });

  return <span hidden />;
};

const visit = (url: string): void => {
  root.render(<HistoryOf keyOf={keyOf} url={url} />);
};

const mockChangeUrl = jest.fn((_id: string, url: string) => visit(url));

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcessesActions: () =>
    ({ url: mockChangeUrl }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));

const goTo = (...urls: string[]): void =>
  urls.forEach((url) => act(() => visit(url)));

const move = (step: number): void => act(() => latest.moveHistory(step));

describe("a window's history", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    keyOf = undefined;
    mockChangeUrl.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  describe("with each url an entry of its own, as the web Browser and the File Explorer have it", () => {
    it("adds an entry for each url, one page's in other forms or letter case too", () => {
      goTo(
        "https://example.com/a",
        "https://example.com/A",
        "HTTPS://example.com/a",
        "https://example.com/a/"
      );

      expect([latest.history, latest.position]).toStrictEqual([
        [
          "https://example.com/a",
          "https://example.com/A",
          "HTTPS://example.com/a",
          "https://example.com/a/",
        ],
        3,
      ]);
    });

    it("adds an Autonomi address and a link to it as two entries", () => {
      goTo(ADDRESS, `autonomi://${ADDRESS}`);

      expect(latest.history).toStrictEqual([ADDRESS, `autonomi://${ADDRESS}`]);
    });

    it("goes back and forward, setting the url, and drops the entries ahead for a new url", () => {
      goTo("/Users", "/Users/Public", "/Users/Public/Desktop");
      move(-2);

      expect([
        latest.currentUrl,
        latest.canGoBack,
        latest.canGoForward,
      ]).toStrictEqual(["/Users", false, true]);
      expect(mockChangeUrl).toHaveBeenLastCalledWith("Browser", "/Users");

      move(1);
      goTo("/Users/Public/Documents");

      expect([latest.history, latest.position]).toStrictEqual([
        ["/Users", "/Users/Public", "/Users/Public/Documents"],
        2,
      ]);
    });

    it("adds a url again after another", () => {
      goTo("/a", "/b", "/a");

      expect(latest.history).toStrictEqual(["/a", "/b", "/a"]);
    });
  });

  describe("with the Autonomi Browser's key", () => {
    beforeEach(() => {
      keyOf = historyKey;
    });

    it("takes one file's urls in a row for one entry, in the form asked for last", () => {
      goTo(
        "",
        ADDRESS,
        `autonomi://${ADDRESS}`,
        `ANT://${ADDRESS.toUpperCase()}`
      );

      expect([latest.history, latest.position]).toStrictEqual([
        ["", `ANT://${ADDRESS.toUpperCase()}`],
        1,
      ]);
    });

    it("goes back once from a file asked for in two forms to the page before, and on to the next", () => {
      goTo("", ADDRESS, `autonomi://${ADDRESS}`, OTHER);
      move(-1);

      expect([latest.currentUrl, latest.position]).toStrictEqual([
        `autonomi://${ADDRESS}`,
        1,
      ]);

      move(-1);

      expect([latest.currentUrl, latest.canGoBack]).toStrictEqual(["", false]);
    });

    it("adds a file again after another, and anything not an address as the url it is", () => {
      goTo(
        ADDRESS,
        OTHER,
        ADDRESS,
        "/Users/Public/Desktop/Welcome.md.ant",
        "/Users/Public/Desktop/welcome.md.ant"
      );

      expect(latest.history).toStrictEqual([
        ADDRESS,
        OTHER,
        ADDRESS,
        "/Users/Public/Desktop/Welcome.md.ant",
        "/Users/Public/Desktop/welcome.md.ant",
      ]);
    });
  });
});
