import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { followLinks, renderMarkdown } from "components/apps/Marked/functions";
import type * as FileEntryFunctions from "components/system/Files/FileEntry/functions";
import { getNotices } from "components/system/Notices/functions";
import type * as ProcessContext from "contexts/process";
import type * as ProcessDirectory from "contexts/process/directory";
import type * as SessionContext from "contexts/session";
import { LINK_NOTICE_TITLE, useLinkHandler } from "hooks/useLinkHandler";
import { markAppsRegistered } from "utils/apps/registryState";
import { PUBLIC_OS_URL } from "utils/apps/shareLinks";
import { INTERNET_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";


const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";

const mockOpen = jest.fn();
const mockUpdateRecentFiles = jest.fn();

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcessesActions: () =>
    ({ open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useSessionActions: () =>
    ({ updateRecentFiles: mockUpdateRecentFiles }) as unknown as ReturnType<
      typeof SessionContext.useSessionActions
    >,
}));
jest.mock<Partial<typeof ProcessDirectory>>(
  "contexts/process/directory",
  () => ({
    __esModule: true,
    default: {
      "app-ruffle": { opensAutonomiAddress: true },
      AutonomiBrowser: {},
    } as unknown as typeof ProcessDirectory.default,
  })
);
jest.mock<Partial<typeof FileEntryFunctions>>(
  "components/system/Files/FileEntry/functions",
  () => ({
    getProcessByFileExtension: (extension: string) =>
      extension === ".md" ? "Marked" : "",
  })
);

let handleLink: ReturnType<typeof useLinkHandler> | undefined;
let root: Root | undefined;

const Handler: FC = () => {
  const handler = useLinkHandler();

  useEffect(() => {
    handleLink = handler;
  }, [handler]);

  return <span hidden />;
};

const clickLink = (href: string, text = "link"): void => {
  const link = document.createElement("a");

  link.setAttribute("href", href);
  link.textContent = text;
  handleLink?.(
    new MouseEvent("click", { cancelable: true }),
    link.href,
    link.pathname,
    link.textContent
  );
};

describe("links clicked in a page of the OS", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, { open: jest.fn() });
    window.marked = jest.requireActual<Window["marked"]>(
      "public/Program Files/Marked/marked.min.js"
    );
    window.DOMPurify = jest.requireActual<Window["DOMPurify"]>(
      "public/Program Files/Marked/purify.min.js"
    );
  });

  beforeEach(() => {
    jest.clearAllMocks();
    act(() => {
      root = createRoot(document.createElement("div"));
      root.render(<Handler />);
    });
  });

  afterEach(() => act(() => root?.unmount()));

  it.each([
    ["an autonomi:// link", `autonomi://${ADDRESS}`],
    ["an ant:// link in capitals", `ANT://${ADDRESS.toUpperCase()}`],
    ["a bare address", ADDRESS],
    ["a bare address with 0x", `0x${ADDRESS}`],
  ])("opens %s in the Autonomi Browser", (_label, href) => {
    clickLink(href);

    expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
      url: ADDRESS,
    });
    expect(window.open).not.toHaveBeenCalled();
  });

  it.each([
    ["an ant:// link with a path", `ant://${ADDRESS}/README.md`],
    ["an autonomi: link without an address", "autonomi:foo"],
  ])(
    "opens %s in the Autonomi Browser, which says it is no address, and never in a tab",
    (_label, href) => {
      clickLink(href);

      expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", { url: href });
      expect(window.open).not.toHaveBeenCalled();
    }
  );

  it.each(["mailto:someone@example.com", "tel:+441234567890"])(
    "opens %s through the user's browser, as before",
    (href) => {
      clickLink(href);

      expect(window.open).toHaveBeenCalledWith(
        href,
        "_blank",
        "noopener, noreferrer"
      );
      expect(mockOpen).not.toHaveBeenCalled();
    }
  );

  it.each(["[x](javascript:alert(1))", "[x](data:text/html,hi)"])(
    "is never handed the link in %s: a Markdown page shows it with no href",
    (markdown) => {
      const article = document.createElement("article");

      article.innerHTML = renderMarkdown(markdown).html;

      const link = article.querySelector("a");

      expect(link?.textContent).toBe("x");
      expect(link?.hasAttribute("href")).toBe(false);
    }
  );

  it("opens a link to the network that a Markdown page shows in the Autonomi Browser on a middle click", () => {
    const article = document.createElement("article");

    article.innerHTML = renderMarkdown(`[docs](ant://${ADDRESS})`).html;
    followLinks(article, (...args) => handleLink?.(...args));

    const link = article.querySelector("a");

    link?.dispatchEvent(
      new MouseEvent("auxclick", { bubbles: true, button: 1, cancelable: true })
    );

    expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", { url: ADDRESS });
    expect(window.open).not.toHaveBeenCalled();
  });

  it.each([
    ["the public OS", `${PUBLIC_OS_URL}?address=${ADDRESS}`],
    ["this OS", `http://localhost/?address=${ADDRESS}&title=Docs`],
  ])(
    "opens a share link to %s here, in the Autonomi Browser, never in a tab",
    (_label, href) => {
      clickLink(href);

      expect(mockOpen).toHaveBeenCalledWith("AutonomiBrowser", {
        url: ADDRESS,
      });
      expect(window.open).not.toHaveBeenCalled();
    }
  );

  it("opens a share link that names an app here, in that app", async () => {
    markAppsRegistered();
    clickLink(`${PUBLIC_OS_URL}?app=flash&address=${ADDRESS}`);
    await act(() => Promise.resolve());

    expect(mockOpen).toHaveBeenCalledWith("app-ruffle", {
      autonomiAddress: ADDRESS,
      link: { address: ADDRESS },
    });
    expect(window.open).not.toHaveBeenCalled();
  });

  it("opens a web link in a tab of the user's browser, as before", () => {
    clickLink("https://example.com/page");

    expect(window.open).toHaveBeenCalledWith(
      "https://example.com/page",
      "_blank",
      "noopener, noreferrer"
    );
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it.each(["autonomi", "none"])(
    "opens no web link under Connections at %s, a notice saying why, and mail and telephone links as before",
    (level) => {
      loadSettings({ connections: level });

      try {
        clickLink("https://example.com/page");
        clickLink("mailto:someone@example.com");

        expect(jest.mocked(window.open).mock.calls).toStrictEqual([
          ["mailto:someone@example.com", "_blank", "noopener, noreferrer"],
        ]);
        expect(
          getNotices().map(({ text, title }) => [title, text])
        ).toContainEqual([LINK_NOTICE_TITLE, INTERNET_OFF_TEXT]);
      } finally {
        resetSettings();
      }
    }
  );

  it("takes a web page whose path is an address for a web page", () => {
    clickLink(`https://example.com/${ADDRESS}`);

    expect(window.open).toHaveBeenCalledTimes(1);
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it("still opens the sites it can show in the web Browser", () => {
    clickLink("https://en.wikipedia.org/wiki/Autonomi", "Autonomi");

    expect(mockOpen).toHaveBeenCalledWith("Browser", {
      initialTitle: "Autonomi",
      url: "https://en.wikipedia.org/wiki/Autonomi",
    });
  });

  it("still opens a file of the OS with its app", () => {
    handleLink?.(
      new MouseEvent("click", { cancelable: true }),
      "/Users/Public/Documents/notes.md",
      "/Users/Public/Documents/notes.md"
    );

    expect(mockOpen).toHaveBeenCalledWith("Marked", {
      url: "/Users/Public/Documents/notes.md",
    });
    expect(mockUpdateRecentFiles).toHaveBeenCalledWith(
      "/Users/Public/Documents/notes.md",
      "Marked"
    );
  });
});
