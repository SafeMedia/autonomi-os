import {
  checkedLink,
  isLinkVisit,
  LINK_RENAME_MAX_LENGTH,
  LINK_START_MAX,
  LINK_TITLE_MAX_LENGTH,
  linkAppName,
  linkedAppPid,
  linkFileNameOf,
  linkFromSearch,
  linkStartOf,
  linkSystemOf,
  linkTitleOf,
  linkToThisOs,
  PUBLIC_OS_URL,
  shareBaseFor,
  shareUrlFor,
} from "utils/apps/shareLinks";


const ADDRESS =
  "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";
const CATALOG = "c".repeat(64);
const SITE = { hostname: "example.org", origin: "https://example.org" };

describe("share links", () => {
  describe("titles", () => {
    it("keeps plain text on one line", () => {
      expect(linkTitleOf("  Road\n\ttrip  mix ")).toBe("Road trip mix");
    });

    it("takes out control characters and the marks that turn text around", () => {
      expect(linkTitleOf("Safe\u202Egnp.exe\u0007")).toBe("Safe gnp.exe");
    });

    it(`keeps at most ${LINK_TITLE_MAX_LENGTH} characters`, () => {
      expect(linkTitleOf("é".repeat(300))).toHaveLength(LINK_TITLE_MAX_LENGTH);
    });

    it.each([[""], ["   "], [42], [undefined]])(
      "gives no title for %p",
      (value) => {
        expect(linkTitleOf(value)).toBeUndefined();
      }
    );
  });

  describe("starts", () => {
    it.each([
      ["90", 90],
      ["1m30s", 90],
      ["1h2m3s", 3723],
      ["2m", 120],
      ["45s", 45],
      ["1H", 3600],
      [83.7, 83],
    ])("reads %p as %p seconds", (value, seconds) => {
      expect(linkStartOf(value)).toBe(seconds);
    });

    it.each([
      ["0"],
      [0],
      [-5],
      ["-5"],
      ["1.5"],
      ["soon"],
      [""],
      [Number.NaN],
      [LINK_START_MAX + 1],
      [undefined],
    ])("gives no start for %p", (value) => {
      expect(linkStartOf(value)).toBeUndefined();
    });
  });

  describe("systems", () => {
    it.each([
      ["nes", "nes"],
      [" GBC ", "gbc"],
      ["segaMD", "segamd"],
      ["sega-32x", "sega-32x"],
    ])("reads %p as %p", (value, system) => {
      expect(linkSystemOf(value)).toBe(system);
    });

    it.each([
      [""],
      ["-nes"],
      ["n e s"],
      ["../nes"],
      ["fda or hda, by its size"],
      ["nès"],
      ["a".repeat(33)],
      [64],
      [undefined],
    ])("gives no system for %p", (value) => {
      expect(linkSystemOf(value)).toBeUndefined();
    });
  });

  describe("names to save a file under", () => {
    it.each([
      ["myfiles.tar.gz", "myfiles.tar.gz"],
      ["  Road trip.mp4 ", "Road trip.mp4"],
      ["résumé (final).pdf", "résumé (final).pdf"],
      [".hidden", ".hidden"],
      ["README", "README"],
      ["é".repeat(LINK_RENAME_MAX_LENGTH), "é".repeat(LINK_RENAME_MAX_LENGTH)],
    ])("keeps %p as %p", (value, name) => {
      expect(linkFileNameOf(value)).toBe(name);
    });

    it.each([
      [""],
      ["   "],
      ["."],
      [".."],
      ["..."],
      ["../secrets.txt"],
      ["folder/file.txt"],
      [String.raw`folder\file.txt`],
      ["photo\u202Egpj.exe"],
      ["two\nlines.txt"],
      ["bell\u0007.txt"],
      ["é".repeat(LINK_RENAME_MAX_LENGTH + 1)],
      [42],
      [undefined],
    ])("gives no name for %p", (value) => {
      expect(linkFileNameOf(value)).toBeUndefined();
    });
  });

  describe("what a link names", () => {
    it("checks its addresses, start and title", () => {
      expect(
        checkedLink({
          address: `autonomi://${ADDRESS}`,
          playlist: `0x${CATALOG.toUpperCase()}`,
          start: "1m",
          title: " Talk ",
        })
      ).toStrictEqual({
        address: ADDRESS,
        playlist: CATALOG,
        start: 60,
        title: "Talk",
      });
    });

    it("names nothing without a file or a catalog", () => {
      expect(checkedLink({ start: 5, title: "Talk" })).toBeUndefined();
      expect(checkedLink({ address: "not an address" })).toBeUndefined();
    });

    it("keeps the system a file runs on, checked, and none beside a catalog alone, whose items name their own", () => {
      expect(
        checkedLink({ address: ADDRESS, system: " SegaMD ", title: "Sonic" })
      ).toStrictEqual({ address: ADDRESS, system: "segamd", title: "Sonic" });
      expect(checkedLink({ address: ADDRESS, system: "a b" })).toStrictEqual({
        address: ADDRESS,
      });
      expect(checkedLink({ playlist: CATALOG, system: "nes" })).toStrictEqual({
        playlist: CATALOG,
      });
      expect(
        linkFromSearch(`?app=emulator&address=${ADDRESS}&system=gba`)
      ).toStrictEqual({
        app: "emulator",
        link: { address: ADDRESS, system: "gba" },
      });
    });

    it("reads a visit's query, the older autonomiAddress too", () => {
      expect(
        linkFromSearch(`?app=autotube&autonomiAddress=${ADDRESS}&t=90`)
      ).toStrictEqual({
        app: "autotube",
        link: { address: ADDRESS, start: 90 },
      });
      expect(
        linkFromSearch(`?address=${ADDRESS}&autonomiAddress=${CATALOG}`).link
      ).toStrictEqual({ address: ADDRESS });
      expect(linkFromSearch("?url=/Users/Public/notes.txt")).toStrictEqual({
        url: "/Users/Public/notes.txt",
      });
      expect(linkFromSearch("")).toStrictEqual({});
    });

    it("tells a visit by a link that opens something", () => {
      expect(isLinkVisit(`?address=${ADDRESS}`)).toBe(true);
      expect(isLinkVisit("?app=AppStore")).toBe(true);
      expect(isLinkVisit("?url=/Users")).toBe(true);
      expect(isLinkVisit("")).toBe(false);
      expect(isLinkVisit("?app=&t=90")).toBe(false);
    });
  });

  describe("a file's name to save it under", () => {
    it("is read beside a file's address, checked, and none beside a catalog alone", () => {
      expect(
        linkFromSearch(`?address=${ADDRESS}&rename=myfiles.tar.gz`)
      ).toStrictEqual({
        link: { address: ADDRESS, rename: "myfiles.tar.gz" },
      });
      expect(
        linkFromSearch(`?address=${ADDRESS}&rename=..%2Fsecrets.txt`)
      ).toStrictEqual({ link: { address: ADDRESS } });
      expect(
        linkFromSearch(`?catalog=${CATALOG}&rename=games.json`)
      ).toStrictEqual({ link: { playlist: CATALOG } });
    });

    it("is kept from an app's share.link as from a link", () => {
      expect(
        checkedLink({ address: ADDRESS, rename: " notes.md ", title: "Notes" })
      ).toStrictEqual({ address: ADDRESS, rename: "notes.md", title: "Notes" });
      expect(checkedLink({ address: ADDRESS, rename: "a/b" })).toStrictEqual({
        address: ADDRESS,
      });
    });

    it("is written beside the address, before the title, and read again the same; none beside a catalog alone, nor one that is not a name", () => {
      const file = {
        address: ADDRESS,
        rename: "myfiles.tar.gz",
        title: "My files",
      };
      const url = shareUrlFor(file, undefined, PUBLIC_OS_URL);

      expect(url).toBe(
        `${PUBLIC_OS_URL}?address=${ADDRESS}&rename=myfiles.tar.gz&title=My+files`
      );
      expect(linkFromSearch(new URL(url).search)).toStrictEqual({
        link: file,
      });
      expect(
        shareUrlFor(
          { playlist: CATALOG, rename: "games.json" },
          undefined,
          PUBLIC_OS_URL
        )
      ).toBe(`${PUBLIC_OS_URL}?catalog=${CATALOG}`);
      expect(
        shareUrlFor(
          { address: ADDRESS, rename: "../up.txt" },
          undefined,
          PUBLIC_OS_URL
        )
      ).toBe(`${PUBLIC_OS_URL}?address=${ADDRESS}`);
    });
  });

  describe("links the OS writes", () => {
    it("lead to this OS at its own address", () => {
      expect(shareBaseFor(SITE, "/autonomi-os")).toBe(
        "https://example.org/autonomi-os/"
      );
      expect(shareBaseFor(SITE, "")).toBe("https://example.org/");
    });

    it.each([
      ["127.0.0.1", "http://127.0.0.1:27156"],
      ["localhost", "http://localhost:3000"],
      ["os.localhost", "http://os.localhost:3000"],
      ["[::1]", "http://[::1]:3000"],
    ])("lead to the public OS from %s", (hostname, origin) => {
      expect(shareBaseFor({ hostname, origin }, "")).toBe(PUBLIC_OS_URL);
    });

    it("name the app, what it opens, the start and the title, in that order", () => {
      expect(
        shareUrlFor(
          { address: ADDRESS, start: 90, title: "LEGO (sample)" },
          "autotube",
          "https://example.org/autonomi-os/"
        )
      ).toBe(
        `https://example.org/autonomi-os/?app=autotube&address=${ADDRESS}&t=90&title=LEGO+%28sample%29`
      );
    });

    it("name the Flash Player flash, and no app for the Autonomi Browser", () => {
      expect(linkAppName("ruffle")).toBe("flash");
      expect(linkAppName("automusic")).toBe("automusic");
      expect(shareUrlFor({ playlist: CATALOG }, undefined, PUBLIC_OS_URL)).toBe(
        `${PUBLIC_OS_URL}?catalog=${CATALOG}`
      );
    });

    it("read back as they were written", () => {
      const link = {
        address: ADDRESS,
        playlist: CATALOG,
        start: 75,
        title: "Mix & match",
      };
      const url = new URL(shareUrlFor(link, "ruffle", PUBLIC_OS_URL));

      expect(linkFromSearch(url.search)).toStrictEqual({ app: "flash", link });
    });

    it("name the system a file runs on beside its address, before the title, and none beside a catalog alone", () => {
      const game = { address: ADDRESS, system: "nes", title: "Pong Deluxe" };
      const url = shareUrlFor(game, "emulator", PUBLIC_OS_URL);

      expect(url).toBe(
        `${PUBLIC_OS_URL}?app=emulator&address=${ADDRESS}&system=nes&title=Pong+Deluxe`
      );
      expect(linkFromSearch(new URL(url).search)).toStrictEqual({
        app: "emulator",
        link: game,
      });
      expect(
        shareUrlFor(
          { playlist: CATALOG, system: "nes" },
          "emulator",
          PUBLIC_OS_URL
        )
      ).toBe(`${PUBLIC_OS_URL}?app=emulator&catalog=${CATALOG}`);
    });
  });

  describe("catalogs", () => {
    it("are a playlist in AutoTube's and AutoMusic's links, a catalog in the others'", () => {
      expect(
        shareUrlFor({ playlist: CATALOG }, "autotube", PUBLIC_OS_URL)
      ).toBe(`${PUBLIC_OS_URL}?app=autotube&playlist=${CATALOG}`);
      expect(shareUrlFor({ playlist: CATALOG }, "pdf", PUBLIC_OS_URL)).toBe(
        `${PUBLIC_OS_URL}?app=pdf&catalog=${CATALOG}`
      );
      expect(shareUrlFor({ playlist: CATALOG }, "ruffle", PUBLIC_OS_URL)).toBe(
        `${PUBLIC_OS_URL}?app=flash&catalog=${CATALOG}`
      );
    });

    it("are read as the same thing by either name", () => {
      expect(linkFromSearch(`?app=emulator&catalog=${CATALOG}`)).toStrictEqual({
        app: "emulator",
        link: { playlist: CATALOG },
      });
      expect(isLinkVisit(`?catalog=${CATALOG}`)).toBe(true);
    });
  });

  describe("the app a link names", () => {
    const directory = {
      "app-automusic": {},
      "app-autotube": {},
      "app-ruffle": {},
      AutonomiAddFile: {},
      AutonomiBrowser: {},
      AutonomiDownload: {},
      ShareLink: { dialogProcess: true },
    };

    it.each([
      ["autonomibrowser", "AutonomiBrowser"],
      ["APP-AUTOMUSIC", "app-automusic"],
      ["AutoTube", "app-autotube"],
      ["Ruffle", "app-ruffle"],
      ["automusic", "app-automusic"],
      ["flash", "app-ruffle"],
      ["upload", "AutonomiAddFile"],
      ["Upload", "AutonomiAddFile"],
      ["download", "AutonomiDownload"],
      ["DOWNLOAD", "AutonomiDownload"],
    ])("opens %s as %s", (name, pid) => {
      expect(linkedAppPid(name, directory)).toBe(pid);
    });

    it("opens nothing for upload or download on an OS without those windows", () => {
      expect(linkedAppPid("upload", { AutonomiBrowser: {} })).toBeUndefined();
      expect(linkedAppPid("download", { AutonomiBrowser: {} })).toBeUndefined();
    });

    it("writes a link to Download from Autonomi as app=download, with the file's name", () => {
      expect(
        shareUrlFor(
          { address: ADDRESS, rename: "photo.png" },
          "autonomidownload",
          PUBLIC_OS_URL
        )
      ).toBe(
        `${PUBLIC_OS_URL}?app=download&address=${ADDRESS}&rename=photo.png`
      );
      expect(shareUrlFor({}, "autonomiaddfile", PUBLIC_OS_URL)).toBe(
        `${PUBLIC_OS_URL}?app=upload`
      );
    });

    it.each([["sharelink"], ["unknown"], ["app-unknown"]])(
      "opens no app for %s",
      (name) => {
        expect(linkedAppPid(name, directory)).toBeUndefined();
      }
    );
  });

  describe("links in the OS's own pages", () => {
    const page = {
      href: "https://example.org/autonomi-os/",
      origin: "https://example.org",
    };

    it.each([
      [`https://example.org/autonomi-os/?app=automusic&address=${ADDRESS}`],
      [`https://example.org/autonomi-os?app=automusic&address=${ADDRESS}`],
      [`${PUBLIC_OS_URL}?app=automusic&address=${ADDRESS}`],
    ])("are read when they lead to this OS or the public one: %s", (href) => {
      expect(linkToThisOs(href, page, "/autonomi-os")).toStrictEqual({
        app: "automusic",
        link: { address: ADDRESS },
      });
    });

    it.each([
      [`https://example.com/autonomi-os/?address=${ADDRESS}`],
      [`https://example.org/elsewhere/?address=${ADDRESS}`],
      ["https://example.org/autonomi-os/?url=/Users/Public/keys.txt"],
      ["https://example.org/autonomi-os/"],
      ["not a link at all: http://"],
    ])("are left to the browser otherwise: %s", (href) => {
      expect(linkToThisOs(href, page, "/autonomi-os")).toBeUndefined();
    });
  });
});
