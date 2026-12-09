import {
  createDirectoryIndex,
  type DirectoryEntries,
} from "components/apps/Browser/directoryIndex";
import {
  closedNewTabBarHosts,
  INDEX_LINK_MESSAGE,
  indexLinkScript,
  isNewTabBarClosed,
  keepNewTabBarClosed,
  localDocumentTitle,
  MAX_NEW_TAB_BAR_CLOSED,
  NEW_TAB_BAR_CLOSED_KEY,
  NEW_TAB_FEATURES,
  OFFLINE_DOCUMENT_CSP,
  OFFLINE_WRAPPER_CSP,
  offlineSrcDoc,
  openInNewTab,
  parseIndexLinkMessage,
  SRCDOC_SANDBOX,
  webPageAddress,
} from "components/apps/Browser/functions";

const ORIGIN = "http://localhost";
const OS_ORIGIN = "http://localhost:3000";
const HOSTILE_NAME = '/Users/Public/<img src=x onerror="alert(1)">.txt';

const parse = (html: string): Document =>
  new DOMParser().parseFromString(html, "text/html");

describe("browser frame sandbox", () => {
  it("never gives srcdoc content the OS origin", () => {
    expect(SRCDOC_SANDBOX).toBe("allow-scripts allow-forms allow-modals");
    expect(SRCDOC_SANDBOX).not.toContain("allow-same-origin");
    expect(SRCDOC_SANDBOX).not.toContain("allow-popups");
    expect(SRCDOC_SANDBOX).not.toContain("allow-top-navigation");
  });
});

const NOT_WEB_PAGES = [
  // eslint-disable-next-line no-script-url
  "javascript:alert(1)",
  " JavaScript:alert(1)",
  "java\tscript:alert(1)",
  "data:text/html,<p>hi</p>",
  "blob:https://example.com/0",
  "file:///etc/passwd",
  "about:blank",
  "ftp://example.com/",
  "chrome://dino",
  "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
  "/Users/Public/Desktop/page.html",
  "try.autonomi.com",
  "",
];

describe("webPageAddress", () => {
  it.each([
    ["https://try.autonomi.com/", "https://try.autonomi.com/"],
    ["http://example.com", "http://example.com/"],
    ["HTTPS://Example.COM/a b?q=1#top", "https://example.com/a%20b?q=1#top"],
  ])("gives the web address %j as %j", (address, expected) => {
    expect(webPageAddress(address)).toBe(expected);
  });

  it.each(NOT_WEB_PAGES)("gives nothing for %j", (address) => {
    expect(webPageAddress(address)).toBeUndefined();
  });
});

describe("openInNewTab", () => {
  beforeAll(() => {
    Object.assign(window, { open: jest.fn() });
  });

  beforeEach(() => {
    jest.mocked(window.open).mockClear();
  });

  it("opens a web page in a new tab with no handle on the OS and no referrer", () => {
    openInNewTab("https://try.autonomi.com/");

    expect(NEW_TAB_FEATURES).toBe("noopener,noreferrer");
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(window.open).toHaveBeenCalledWith(
      "https://try.autonomi.com/",
      "_blank",
      "noopener,noreferrer"
    );
  });

  it.each(NOT_WEB_PAGES)("never opens %j", (address) => {
    openInNewTab(address);

    expect(window.open).not.toHaveBeenCalled();
  });
});

const sites = (count: number, from = 0): string[] =>
  Array.from({ length: count }, (_, index) => `site-${from + index}.example`);

const refuseStorage = (): never => {
  throw new DOMException("The operation is insecure.", "SecurityError");
};

describe("the host names whose new-tab bar the user closed", () => {
  beforeEach(() => localStorage.clear());

  it("are none at first, then those closed, the latest last", () => {
    expect(closedNewTabBarHosts()).toStrictEqual([]);

    keepNewTabBarClosed("a.example");
    keepNewTabBarClosed("b.example");

    expect(closedNewTabBarHosts()).toStrictEqual(["a.example", "b.example"]);
    expect(isNewTabBarClosed("a.example")).toBe(true);
    expect(isNewTabBarClosed("c.example")).toBe(false);
  });

  it("are kept in the OS's storage, a host closed again only once, as the latest", () => {
    keepNewTabBarClosed("a.example");
    keepNewTabBarClosed("b.example");
    keepNewTabBarClosed("a.example");

    expect(localStorage.getItem(NEW_TAB_BAR_CLOSED_KEY)).toBe(
      JSON.stringify(["b.example", "a.example"])
    );
  });

  it("are the 200 closed most recently", () => {
    expect(MAX_NEW_TAB_BAR_CLOSED).toBe(200);

    localStorage.setItem(NEW_TAB_BAR_CLOSED_KEY, JSON.stringify(sites(200)));
    keepNewTabBarClosed("last.example");

    expect(closedNewTabBarHosts()).toStrictEqual([
      ...sites(199, 1),
      "last.example",
    ]);
  });

  it("are read as the 200 latest from a longer list", () => {
    localStorage.setItem(NEW_TAB_BAR_CLOSED_KEY, JSON.stringify(sites(250)));

    expect(closedNewTabBarHosts()).toStrictEqual(sites(200, 50));
    expect(isNewTabBarClosed("site-0.example")).toBe(false);
  });

  it.each([
    ["not JSON", "{", []],
    ["not a list", '{"a":"b.example"}', []],
    [
      "a list with other things in it",
      '[1,"a.example",null,{}]',
      ["a.example"],
    ],
  ])(
    "are read from storage holding %s as what it can",
    (_kind, stored, expected) => {
      localStorage.setItem(NEW_TAB_BAR_CLOSED_KEY, stored);

      expect(closedNewTabBarHosts()).toStrictEqual(expected);
    }
  );

  it("are none, and closing does not throw, when storage refuses to be used", () => {
    const spies = [
      jest
        .spyOn(Storage.prototype, "getItem")
        .mockImplementation(refuseStorage),
      jest
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(refuseStorage),
    ];

    expect(() => keepNewTabBarClosed("a.example")).not.toThrow();
    expect(closedNewTabBarHosts()).toStrictEqual([]);
    expect(isNewTabBarClosed("a.example")).toBe(false);

    spies.forEach((spy) => spy.mockRestore());
  });
});

describe("localDocumentTitle", () => {
  it("uses the static <title> of the file", () => {
    expect(
      localDocumentTitle(
        "<html><head><title>  My &amp; Page\n  </title></head></html>",
        "/Users/Public/page.html"
      )
    ).toBe("My & Page");
  });

  it("falls back to the file name without a title", () => {
    expect(localDocumentTitle("<p>hello</p>", "/Users/Public/page.html")).toBe(
      "page.html"
    );
    expect(localDocumentTitle("<title> </title>", "/a/b/c.htm")).toBe("c.htm");
    expect(localDocumentTitle("", "/x.html")).toBe("x.html");
  });

  it("keeps the title to one short line", () => {
    const title = localDocumentTitle(
      `<title>${"long ".repeat(100)}</title>`,
      "/x.html"
    );

    expect(title.length).toBeLessThanOrEqual(200);
    expect(title).not.toContain("\n");
  });

  it("does not run scripts or load anything while reading the title", () => {
    const onError = jest.fn();
    const scope = window as unknown as { boom?: () => void };

    scope.boom = onError;
    expect(
      localDocumentTitle(
        '<script>window.boom()</script><img src="x" onerror="window.boom()"><title>t</title>',
        "/x.html"
      )
    ).toBe("t");
    expect(onError).not.toHaveBeenCalled();
    delete scope.boom;
  });
});

describe("parseIndexLinkMessage", () => {
  it("returns the href of a well-formed message", () => {
    expect(
      parseIndexLinkMessage({
        href: `${ORIGIN}/Users/Public`,
        type: INDEX_LINK_MESSAGE,
      })
    ).toBe(`${ORIGIN}/Users/Public`);
  });

  it.each([
    ["undefined", undefined],
    ["a string", "string"],
    ["no type", { href: "/x" }],
    ["a non-string href", { href: 1, type: INDEX_LINK_MESSAGE }],
    ["an empty href", { href: "", type: INDEX_LINK_MESSAGE }],
    ["another type", { href: "/x", type: "other" }],
    ["an over-long href", { href: "a".repeat(5000), type: INDEX_LINK_MESSAGE }],
  ])("refuses %s", (_name, data) => {
    expect(parseIndexLinkMessage(data)).toBeUndefined();
  });
});

describe("indexLinkScript", () => {
  it("posts clicks to the given origin", () => {
    const script = indexLinkScript(OS_ORIGIN);

    expect(script.startsWith("<script>")).toBe(true);
    expect(script.endsWith("</script>")).toBe(true);
    expect(script).toContain(`"${OS_ORIGIN}"`);
    expect(script).toContain("window.parent.postMessage(");
    expect(script).toContain(`"${INDEX_LINK_MESSAGE}"`);
  });

  it("stops the link's own navigation and cannot end its own element", () => {
    expect(indexLinkScript(OS_ORIGIN)).toContain("event.preventDefault()");

    const hostile = indexLinkScript('</script><script>alert(1)//"');

    expect(hostile.slice("<script>".length, -"</script>".length)).not.toMatch(
      /<\/script/i
    );
  });
});

describe("createDirectoryIndex", () => {
  const entries: DirectoryEntries[] = [
    { href: "/Users", icon: "back" },
    { href: "/Users/Public/Documents", icon: "folder" },
    {
      description: 'Shortcut "to" <b>somewhere</b>',
      href: "/Users/Public/Link.url",
      modified: 1_700_000_000_000,
    },
    { href: HOSTILE_NAME, modified: 1_700_000_000_000, size: 1234 },
    { href: "/Users/Public/plain & simple.html", size: 12 },
  ];
  const index = createDirectoryIndex(
    "/Users/Public",
    ORIGIN,
    {},
    entries,
    OS_ORIGIN
  );
  const doc = parse(index.html);
  const names = [...doc.querySelectorAll("td a[type]")]
    .map((link) => link.textContent)
    .filter(Boolean);

  it("escapes names and descriptions", () => {
    expect(doc.querySelector("img[onerror]")).toBeNull();
    expect(doc.querySelector("b")).toBeNull();
    expect(doc.title).toBe("Index of /Users/Public");
    expect(names).toContain('<img src=x onerror="alert(1)">.txt');
    expect(doc.body.textContent).toContain('Shortcut "to" <b>somewhere</b>');
  });

  it("names folders, the parent directory and plain files", () => {
    expect(names).toContain("plain & simple.html");
    expect(names).toContain("Parent Directory");
    expect(names).toContain("Documents/");
  });

  it("writes only hrefs that are in its link table", () => {
    const hrefs = [...doc.querySelectorAll("a[href]")].map(
      (link) => link.getAttribute("href") as string
    );

    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.every((href) => index.links.has(href))).toBe(true);
    expect([...index.links.keys()].every((href) => hrefs.includes(href))).toBe(
      true
    );
  });

  it("knows what each entry link does", () => {
    expect(index.links.get(`${ORIGIN}/Users`)).toStrictEqual({
      kind: "folder",
      path: "/Users",
    });
    expect(index.links.get(`${ORIGIN}/Users/Public/Documents`)).toStrictEqual({
      kind: "folder",
      path: "/Users/Public/Documents",
    });
    expect(index.links.get(`${ORIGIN}/Users/Public/Link.url`)).toStrictEqual({
      kind: "file",
      path: "/Users/Public/Link.url",
    });
    expect(index.links.get(`${ORIGIN}${HOSTILE_NAME}`)).toStrictEqual({
      kind: "file",
      path: HOSTILE_NAME,
    });
  });

  it("toggles the sort direction of the active column only", () => {
    const sorted = createDirectoryIndex(
      "/",
      ORIGIN,
      { C: "S", O: "A" },
      [],
      OS_ORIGIN
    );

    expect([...sorted.links.keys()]).toStrictEqual([
      `${ORIGIN}?C=N;O=A`,
      `${ORIGIN}?C=M;O=A`,
      `${ORIGIN}?C=S;O=D`,
      `${ORIGIN}?C=D;O=A`,
    ]);
    expect(sorted.links.get(`${ORIGIN}?C=S;O=D`)).toStrictEqual({
      kind: "sort",
      search: "?C=S;O=D",
    });
    expect(index.links.has(`${ORIGIN}?C=N;O=D`)).toBe(true);
  });

  it("carries the click script for the opaque frame", () => {
    const scripts = doc.querySelectorAll("script");

    expect(scripts).toHaveLength(1);
    expect(scripts[0].textContent).toContain(`"${OS_ORIGIN}"`);
    expect(index.html).toContain(indexLinkScript(OS_ORIGIN));
  });
});

const directives = (policy: string): Map<string, string> =>
  new Map(
    policy.split(";").map((directive) => {
      const [name, ...sources] = directive.trim().split(/\s+/);

      return [name, sources.join(" ")];
    })
  );

describe("local HTML from an app without internet access", () => {
  const HOSTILE_FILE = [
    "<!doctype html><title>Notes</title>",
    '<img src="https://example.com/?leak=1" alt="&quot;x&quot; &amp; y">',
    '"></iframe><script>alert(1)</script><iframe src="https://example.com/frame">',
    '<meta http-equiv="refresh" content="0;url=https://example.com/go">',
  ].join("");

  it("lets the file run its own scripts and inline data, and load nothing from the network", () => {
    const policy = directives(OFFLINE_DOCUMENT_CSP);

    expect(policy.get("default-src")).toBe("blob: data:");
    expect(policy.get("script-src")).toBe(
      "blob: data: 'unsafe-inline' 'unsafe-eval'"
    );
    expect(policy.get("form-action")).toBe("'none'");
    expect(policy.get("base-uri")).toBe("'none'");
    expect(OFFLINE_DOCUMENT_CSP).not.toMatch(/https?:|wss?:|\*|'self'/);
  });

  it("stops the file's frame from being navigated anywhere", () => {
    expect(OFFLINE_WRAPPER_CSP).toBe(
      `${OFFLINE_DOCUMENT_CSP}; frame-src 'none'`
    );
    expect(directives(OFFLINE_WRAPPER_CSP).get("frame-src")).toBe("'none'");
  });

  it("puts the file, after its own policy, in one sandboxed frame of a wrapper with the wrapper's policy", () => {
    const wrapper = parse(offlineSrcDoc(HOSTILE_FILE));
    const metas = [...wrapper.head.querySelectorAll("meta[http-equiv]")];
    const frames = wrapper.querySelectorAll("iframe");
    const [frame] = frames;

    expect(metas.map((meta) => meta.getAttribute("content"))).toStrictEqual([
      OFFLINE_WRAPPER_CSP,
    ]);
    expect(frames).toHaveLength(1);
    expect(frame.getAttribute("sandbox")).toBe(SRCDOC_SANDBOX);
    expect(wrapper.querySelectorAll("script")).toHaveLength(0);
    expect(frame.getAttribute("srcdoc")).toBe(
      `<meta http-equiv="Content-Security-Policy" content="${OFFLINE_DOCUMENT_CSP}">${HOSTILE_FILE}`
    );
  });

  it("gives the file's document its policy before any of its own markup", () => {
    const frame = parse(offlineSrcDoc(HOSTILE_FILE)).querySelector("iframe");
    const inner = parse(frame?.getAttribute("srcdoc") ?? "");
    const first = inner.head.firstElementChild;

    expect(first?.getAttribute("http-equiv")).toBe("Content-Security-Policy");
    expect(first?.getAttribute("content")).toBe(OFFLINE_DOCUMENT_CSP);
    expect(inner.title).toBe("Notes");
  });
});
