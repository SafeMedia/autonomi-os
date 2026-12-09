import {
  BOOKMARKS_URL,
  OLD_SITE_MAKER_URL,
  SITE_MAKER_ICON,
  SITE_MAKER_TITLE,
  SITE_MAKER_URL,
} from "components/apps/AutonomiBrowser/builtInPages";
import {
  BUILT_IN_BOOKMARKS,
  EXAMPLES,
} from "components/apps/AutonomiBrowser/config";
import type * as Config from "components/apps/AutonomiBrowser/config";
import { shortAddress } from "utils/apps/autonomiLinks";
import {
  addBookmark,
  type Bookmark,
  bookmarkOf,
  BROWSER_BOOKMARKS_KEY,
  browserBookmarks,
  isBookmarked,
  MAX_BOOKMARK_NAME,
  MAX_BOOKMARKS,
  missingExamples,
  removeBookmark,
  resetBrowserBookmarks,
  restoreExamples,
  subscribeBrowserBookmarks,
  SUPERSEDED_EXAMPLES,
} from "utils/apps/browserBookmarks";


jest.mock<Partial<typeof Config>>(
  "components/apps/AutonomiBrowser/config",
  () => ({ BUILT_IN_BOOKMARKS: [], EXAMPLES: [] })
);

const nthAddress = (n: number): string => n.toString(16).padStart(64, "0");
const [A, B, C, X, Y] = [1, 2, 3, 4, 5].map(nthAddress);
const CAPITALS = "A".repeat(64);

const exampleAt = (address: string, name: string): Required<Bookmark> => ({
  address,
  description: `what ${name} is`,
  icon: "/System/Icons/marked.webp",
  name,
});

const FIRST = exampleAt(A, "First.md");
const SECOND = exampleAt(B, "second.jpg");
const THIRD = exampleAt(C, "Third");
const [SITE_MAKER] = jest.requireActual<typeof Config>(
  "components/apps/AutonomiBrowser/config"
).BUILT_IN_BOOKMARKS;
const [[OLD_LIGHTHOUSE, LIGHTHOUSE]] = [...SUPERSEDED_EXAMPLES];
const LIGHTHOUSE_EXAMPLE = exampleAt(LIGHTHOUSE, "Lighthouse");

const stored = (): unknown =>
  JSON.parse(window.localStorage.getItem(BROWSER_BOOKMARKS_KEY) ?? "null");

const keep = (bookmarks: unknown[], offered: string[]): void =>
  window.localStorage.setItem(
    BROWSER_BOOKMARKS_KEY,
    JSON.stringify({ bookmarks, offered })
  );

const names = (): string[] => browserBookmarks().map(({ name }) => name);

const startAgain = (): string[] => {
  resetBrowserBookmarks();

  return names();
};

describe("the Autonomi Browser's bookmarks", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetBrowserBookmarks();
    BUILT_IN_BOOKMARKS.length = 0;
    EXAMPLES.length = 0;
    EXAMPLES.push(FIRST, SECOND);
  });

  it("are the OS's examples the first time, kept with their addresses as offered", () => {
    expect(browserBookmarks()).toStrictEqual([FIRST, SECOND]);
    expect(stored()).toStrictEqual({
      bookmarks: [FIRST, SECOND],
      offered: [A, B],
    });
  });

  it("add a bookmark after the others, by its address and name alone, and remove it", () => {
    const added = addBookmark({ address: X, name: "Mine" });
    const kept = [names(), isBookmarked(X), stored()];

    removeBookmark(X);

    expect(added).toBe(true);
    expect(kept).toStrictEqual([
      ["First.md", "second.jpg", "Mine"],
      true,
      {
        bookmarks: [FIRST, SECOND, { address: X, name: "Mine" }],
        offered: [A, B],
      },
    ]);
    expect([names(), isBookmarked(X)]).toStrictEqual([
      ["First.md", "second.jpg"],
      false,
    ]);
  });

  it("add an example removed before as the OS offers it, by its own name, description and icon, whatever it is added by", () => {
    removeBookmark(A);

    const added = addBookmark({ address: A, name: "Its page's title" });

    expect(added).toBe(true);
    expect(browserBookmarks()).toStrictEqual([SECOND, FIRST]);
  });

  it("refuse a file bookmarked already, one that is no address, and one more than the cap, changing nothing", () => {
    const refused = [
      addBookmark({ address: A, name: "First again" }),
      addBookmark({ address: "not an address", name: "Nowhere" }),
      addBookmark({ address: CAPITALS, name: "Capitals" }),
    ];

    Array.from({ length: MAX_BOOKMARKS }, (_, n) =>
      addBookmark({ address: nthAddress(n + 100), name: `Page ${n}` })
    );

    const full = [
      browserBookmarks().length,
      isBookmarked(nthAddress(597)),
      isBookmarked(nthAddress(598)),
      isBookmarked(CAPITALS.toLowerCase()),
    ];

    expect(refused).toStrictEqual([false, false, false]);
    expect(MAX_BOOKMARKS).toBe(500);
    expect(full).toStrictEqual([MAX_BOOKMARKS, true, false, false]);
    expect(stored()).toMatchObject({ offered: [A, B] });
  });

  it("survive a reload: the list is read from storage again", () => {
    addBookmark({ address: X, name: "Mine" });
    removeBookmark(A);

    expect(startAgain()).toStrictEqual(["second.jpg", "Mine"]);
  });

  it("offer an example added to the OS later once: it joins the list at the end, and stays removed once removed", () => {
    removeBookmark(A);

    const withoutFirst = startAgain();

    EXAMPLES.push(THIRD);

    const withThird = startAgain();

    removeBookmark(C);

    expect(withoutFirst).toStrictEqual(["second.jpg"]);
    expect(withThird).toStrictEqual(["second.jpg", "Third"]);
    expect(startAgain()).toStrictEqual(["second.jpg"]);
    expect(stored()).toStrictEqual({ bookmarks: [SECOND], offered: [A, B, C] });
  });

  it("bring the missing examples back after the others, in the home page's order", () => {
    EXAMPLES.push(THIRD);
    removeBookmark(A);
    removeBookmark(C);
    addBookmark({ address: X, name: "Mine" });

    const missing = missingExamples();

    restoreExamples();

    expect(missing).toStrictEqual([FIRST, THIRD]);
    expect(browserBookmarks()).toStrictEqual([
      SECOND,
      { address: X, name: "Mine" },
      FIRST,
      THIRD,
    ]);
    expect(missingExamples()).toStrictEqual([]);
  });

  it("tell their listeners of a change here, and follow another tab's change or its clear() of the storage, not a change to another key", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeBrowserBookmarks(listener);

    addBookmark({ address: X, name: "Mine" });

    const here = listener.mock.calls.length;

    window.localStorage.setItem(
      BROWSER_BOOKMARKS_KEY,
      JSON.stringify({
        bookmarks: [{ address: Y, name: "Theirs" }],
        offered: [A, B],
      })
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: BROWSER_BOOKMARKS_KEY })
    );

    const theirs = [listener.mock.calls.length, names()];

    window.dispatchEvent(
      new StorageEvent("storage", { key: "autonomi-os-settings" })
    );

    const other = [listener.mock.calls.length, names()];

    window.localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: undefined }));

    const cleared = [listener.mock.calls.length, names()];

    unsubscribe();
    addBookmark({ address: X, name: "Mine" });

    expect(here).toBe(1);
    expect(theirs).toStrictEqual([2, ["Theirs"]]);
    expect(other).toStrictEqual([2, ["Theirs"]]);
    expect(cleared).toStrictEqual([3, ["First.md", "second.jpg"]]);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("drop what does not read, name a bookmark without a name by its short address, keep each address once and at most the cap", () => {
    window.localStorage.setItem(
      BROWSER_BOOKMARKS_KEY,
      JSON.stringify({
        bookmarks: [
          { address: X, name: "Mine" },
          { address: X, name: "Mine again" },
          { address: Y },
          { address: "short", name: "No address" },
          { name: "Nothing" },
          "text",
          ...Array.from({ length: MAX_BOOKMARKS }, (_, n) => ({
            address: nthAddress(n + 100),
            name: `Page ${n}`,
          })),
        ],
        offered: [A, "junk", A, B],
      })
    );

    const list = browserBookmarks();

    expect(list.slice(0, 2)).toStrictEqual([
      { address: X, name: "Mine" },
      { address: Y, name: shortAddress(Y) },
    ]);
    expect(list).toHaveLength(MAX_BOOKMARKS);
    expect(isBookmarked(nthAddress(100 + MAX_BOOKMARKS - 2))).toBe(false);
  });

  it("start over when what is kept is not a list, with the examples", () => {
    window.localStorage.setItem(BROWSER_BOOKMARKS_KEY, "[1, 2");

    expect(names()).toStrictEqual(["First.md", "second.jpg"]);

    window.localStorage.setItem(BROWSER_BOOKMARKS_KEY, JSON.stringify([A]));
    resetBrowserBookmarks();

    expect(names()).toStrictEqual(["First.md", "second.jpg"]);
  });

  it("check a bookmark as the storage's are checked: control characters and length cut, an example's description and icon kept, an icon that is no path dropped", () => {
    expect(bookmarkOf(exampleAt(A, "First.md"))).toStrictEqual(FIRST);
    expect(
      bookmarkOf({
        address: A,
        description: "",
        icon: "https://example.com/icon.png",
        name: `‮${"n".repeat(MAX_BOOKMARK_NAME + 50)}\u0007`,
      })
    ).toStrictEqual({ address: A, name: "n".repeat(MAX_BOOKMARK_NAME) });
    expect(MAX_BOOKMARK_NAME).toBe(200);
    expect(bookmarkOf(undefined)).toBeUndefined();
  });

  describe("of the browser's own pages", () => {
    beforeEach(() => {
      BUILT_IN_BOOKMARKS.push(SITE_MAKER);
    });

    it("start with Site Maker ahead of the examples, by its url, with its description and icon", () => {
      expect(SITE_MAKER).toStrictEqual({
        description:
          "design a website, page by page, and publish it on Autonomi",
        icon: "/System/Icons/site_maker.webp",
        name: "Site Maker",
        url: "about:site-maker",
      });
      expect(browserBookmarks()).toStrictEqual([SITE_MAKER, FIRST, SECOND]);
      expect(stored()).toStrictEqual({
        bookmarks: [SITE_MAKER, FIRST, SECOND],
        offered: [SITE_MAKER_URL, A, B],
      });
      expect(isBookmarked(SITE_MAKER_URL)).toBe(true);
    });

    it("offer Site Maker once to a list kept before it, ahead of the others; removed, it stays removed", () => {
      window.localStorage.setItem(
        BROWSER_BOOKMARKS_KEY,
        JSON.stringify({
          bookmarks: [SECOND, { address: X, name: "Mine" }],
          offered: [A, B],
        })
      );

      const offered = names();

      removeBookmark(SITE_MAKER_URL);

      expect(offered).toStrictEqual([SITE_MAKER_TITLE, "second.jpg", "Mine"]);
      expect(startAgain()).toStrictEqual(["second.jpg", "Mine"]);
      expect(stored()).toStrictEqual({
        bookmarks: [SECOND, { address: X, name: "Mine" }],
        offered: [A, B, SITE_MAKER_URL],
      });
    });

    it("bring Site Maker back with the examples, ahead of the others, and add it once", () => {
      removeBookmark(SITE_MAKER_URL);
      removeBookmark(A);

      const missing = missingExamples();

      restoreExamples();

      expect(missing).toStrictEqual([SITE_MAKER, FIRST]);
      expect(browserBookmarks()).toStrictEqual([SITE_MAKER, SECOND, FIRST]);
      expect(addBookmark({ ...SITE_MAKER, name: "Again" })).toBe(false);
    });

    it("refuse a url of none of the browser's own pages, written or read, and name one of its own without a name by its own name", () => {
      const refused = [
        addBookmark({
          name: "Blank",
          url: "about:blank",
        } as unknown as Bookmark),
        bookmarkOf({ name: "Settings", url: "about:config" }),
        bookmarkOf({ name: "Web", url: "https://example.com/" }),
      ];

      window.localStorage.setItem(
        BROWSER_BOOKMARKS_KEY,
        JSON.stringify({
          bookmarks: [
            { name: "Blank", url: "about:blank" },
            { url: BOOKMARKS_URL },
            { icon: SITE_MAKER_ICON, url: SITE_MAKER_URL },
          ],
          offered: [A, B, "about:blank", SITE_MAKER_URL],
        })
      );
      resetBrowserBookmarks();

      const read = browserBookmarks();

      addBookmark({ address: X, name: "Mine" });

      expect(refused).toStrictEqual([false, undefined, undefined]);
      expect(read).toStrictEqual([
        { name: "Bookmarks", url: BOOKMARKS_URL },
        { icon: SITE_MAKER_ICON, name: SITE_MAKER_TITLE, url: SITE_MAKER_URL },
      ]);
      expect(stored()).toMatchObject({ offered: [A, B, SITE_MAKER_URL] });
    });
  });

  describe("of Site Maker, kept at the url it had while it was called Page Maker", () => {
    const OLD_BOOKMARK = {
      description: "design a Markdown page and publish it on Autonomi",
      icon: "/System/Icons/page_maker.webp",
      name: "Page Maker",
      url: OLD_SITE_MAKER_URL,
    };

    beforeEach(() => {
      BUILT_IN_BOOKMARKS.push(SITE_MAKER);
    });

    it("move it to its new url in place, named, described and drawn as the OS's config has it now, once", () => {
      keep([FIRST, OLD_BOOKMARK, SECOND], [OLD_SITE_MAKER_URL, A, B]);

      const moved = browserBookmarks();
      const written = stored();

      expect(moved).toStrictEqual([FIRST, SITE_MAKER, SECOND]);
      expect(written).toStrictEqual({
        bookmarks: [FIRST, SITE_MAKER, SECOND],
        offered: [OLD_SITE_MAKER_URL, A, B, SITE_MAKER_URL],
      });
      expect(startAgain()).toStrictEqual([
        "First.md",
        "Site Maker",
        "second.jpg",
      ]);
      expect(stored()).toStrictEqual(written);
    });

    it("keep it removed when it was removed at its old url, and bring it back with the examples at its new one", () => {
      keep([FIRST, SECOND], [OLD_SITE_MAKER_URL, A, B]);

      const kept = [names(), startAgain(), stored()];

      restoreExamples();

      expect(kept).toStrictEqual([
        ["First.md", "second.jpg"],
        ["First.md", "second.jpg"],
        {
          bookmarks: [FIRST, SECOND],
          offered: [OLD_SITE_MAKER_URL, A, B, SITE_MAKER_URL],
        },
      ]);
      expect(browserBookmarks()).toStrictEqual([SITE_MAKER, FIRST, SECOND]);
    });

    it("keep it once when it is bookmarked at both urls, at its new one", () => {
      keep(
        [OLD_BOOKMARK, FIRST, SITE_MAKER],
        [OLD_SITE_MAKER_URL, SITE_MAKER_URL, A, B]
      );

      expect(names()).toStrictEqual(["First.md", "Site Maker"]);
      expect(stored()).toStrictEqual({
        bookmarks: [FIRST, SITE_MAKER],
        offered: [OLD_SITE_MAKER_URL, SITE_MAKER_URL, A, B],
      });
    });

    it("move it by its own name alone when the OS's config offers it no more", () => {
      BUILT_IN_BOOKMARKS.length = 0;
      keep([OLD_BOOKMARK, FIRST, SECOND], [OLD_SITE_MAKER_URL, A, B]);

      expect(browserBookmarks()).toStrictEqual([
        { name: SITE_MAKER_TITLE, url: SITE_MAKER_URL },
        FIRST,
        SECOND,
      ]);
    });
  });

  describe("of an example published again at a new address", () => {
    beforeEach(() => {
      EXAMPLES.push(LIGHTHOUSE_EXAMPLE);
    });

    it("follow it: the bookmark at its old address is at its new one, in its place and as it was, the new address offered", () => {
      window.localStorage.setItem(
        BROWSER_BOOKMARKS_KEY,
        JSON.stringify({
          bookmarks: [
            FIRST,
            { ...LIGHTHOUSE_EXAMPLE, address: OLD_LIGHTHOUSE, name: "Mine" },
            SECOND,
          ],
          offered: [A, B, OLD_LIGHTHOUSE],
        })
      );

      const followed = { ...LIGHTHOUSE_EXAMPLE, name: "Mine" };

      expect(browserBookmarks()).toStrictEqual([FIRST, followed, SECOND]);
      expect(stored()).toStrictEqual({
        bookmarks: [FIRST, followed, SECOND],
        offered: [A, B, OLD_LIGHTHOUSE, LIGHTHOUSE],
      });
      expect(startAgain()).toStrictEqual(["First.md", "Mine", "second.jpg"]);
    });

    it("keep it once when it is bookmarked at both addresses, and offer it no more once removed at its old one", () => {
      window.localStorage.setItem(
        BROWSER_BOOKMARKS_KEY,
        JSON.stringify({
          bookmarks: [
            { ...LIGHTHOUSE_EXAMPLE, address: OLD_LIGHTHOUSE, name: "Old" },
            FIRST,
            LIGHTHOUSE_EXAMPLE,
          ],
          offered: [A, B, OLD_LIGHTHOUSE],
        })
      );

      const both = names();

      window.localStorage.setItem(
        BROWSER_BOOKMARKS_KEY,
        JSON.stringify({ bookmarks: [FIRST], offered: [A, B, OLD_LIGHTHOUSE] })
      );

      expect(both).toStrictEqual(["First.md", "Lighthouse"]);
      expect(startAgain()).toStrictEqual(["First.md"]);
      expect(stored()).toStrictEqual({
        bookmarks: [FIRST],
        offered: [A, B, OLD_LIGHTHOUSE, LIGHTHOUSE],
      });
    });
  });

  it("keep a change for this page when the storage has no room", () => {
    browserBookmarks();

    const setItem = jest
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });

    try {
      addBookmark({ address: X, name: "Mine" });
    } finally {
      setItem.mockRestore();
    }

    expect(names()).toStrictEqual(["First.md", "second.jpg", "Mine"]);
    expect(stored()).toStrictEqual({
      bookmarks: [FIRST, SECOND],
      offered: [A, B],
    });
  });
});
