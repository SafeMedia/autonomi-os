import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { closeUnsavedText } from "contexts/process/functions";
import { FILE_MAX_BYTES } from "utils/apps/bridgeData";
import { BRIDGE_LIMITS } from "utils/apps/protocol";


const DOCS_PATH = [
  join(process.cwd(), "..", "documentation", "PACK_CREATION_INSTRUCTIONS.md"),
  join(process.cwd(), "PACK_CREATION_INSTRUCTIONS.md"),
].find((path) => existsSync(path));

const DOCS = (DOCS_PATH ? readFileSync(DOCS_PATH, "utf8") : "").replace(
  /\r\n/g,
  "\n"
);

const section = (heading: string): string => {
  const start = DOCS.indexOf(`\n${heading}\n`);

  if (start === -1) throw new Error(`No section "${heading}"`);

  const level = /^#+/.exec(heading)?.[0] ?? "#";
  const rest = DOCS.slice(start + heading.length + 2);
  const next = new RegExp(`\\n#{1,${level.length}} `).exec(rest);

  return next ? rest.slice(0, next.index) : rest;
};

const bytesText = (bytes: number): string => bytes.toLocaleString("en-US");

const permissionRow = (key: string): string =>
  section("### 1.4 Permission keys")
    .split("\n")
    .find((line) => line.startsWith(`| \`${key}\``))
    ?.replace(/\s+/g, " ") ?? "";

describe("the pack creation instructions", () => {
  if (!DOCS_PATH) {
    it.todo(
      "are read from ../documentation, which is not beside this repository"
    );

    return;
  }

  it("says that Connections give no app the internet under Autonomi network only and None, and the code apps get", () => {
    const keys = section("### 1.4 Permission keys").replace(/\s+/g, " ");
    const rules = section("### 1.7 Rules a pack must follow").replace(
      /\s+/g,
      " "
    );
    const network = section(
      "### 1.8 Using the Autonomi network from a pack"
    ).replace(/\s+/g, " ");

    expect(keys).toContain(
      "no app is given `internet.hosts` or `internet.any`, whatever its switches say"
    );
    expect(keys).toContain(
      '"Internet access for apps is off in Settings › Network."'
    );
    expect(rules).toContain("gives no app the internet");
    expect(network).toContain(
      'refuse at once with the code `denied` and the sentence "Connections to the Autonomi network are off in Settings › Network."'
    );
  });

  it("says how large a message may be, and the file bytes that may go past it", () => {
    const glance = section("### 1.6 The `window.os` API at a glance");
    const words = glance.replace(/\s+/g, " ");

    expect(glance).toContain("at most 32 MB");
    expect(words).toContain(
      `up to 1 GiB (${bytesText(FILE_MAX_BYTES)} bytes, the largest file an app reads or writes through the OS) for \`download.save\`, \`fs.write\`, \`pick.save\` and \`folder.write\`, up to 1 GB (${bytesText(BRIDGE_LIMITS.autonomiUploadBytes)} bytes) for \`autonomi.upload\``
    );
    expect(words).toContain("one such message per method");
  });

  it("says that memory bounds a file before the bridge does", () => {
    expect(
      section("### 1.6 The `window.os` API at a glance").replace(/\s+/g, " ")
    ).toContain(
      "Memory is the real bound, not these numbers: the app holds a file it is handed whole, and the OS page holds its bytes while it reads them from the file system or the network"
    );
  });

  it("says how large a file an app may download from the Autonomi network, and how its downloads count", () => {
    const network = section(
      "### 1.8 Using the Autonomi network from a pack"
    ).replace(/\s+/g, " ");

    expect(network).toContain(
      `a file of at most 1 GB (${bytesText(BRIDGE_LIMITS.autonomiFileBytes)} bytes, so it always fits a write through the OS;`
    );
    expect(network).toContain(
      `at most ${BRIDGE_LIMITS.autonomiInFlightBytes / 1e9} GB of them at once (each counted at its cap`
    );
    expect(permissionRow("autonomi.read")).toContain("whole files, up to 1 GB");
  });

  it("says how a pack gets a picture of a video's frame, which the OS reads by streaming, and what it costs", () => {
    const network = section(
      "### 1.8 Using the Autonomi network from a pack"
    ).replace(/\s+/g, " ");

    expect(network).toContain(
      "`os.autonomi.frame(address, { at, maxWidth, onProgress, signal })` gives `{ bytes, contentType, duration, height, width }`"
    );
    expect(network).toContain(
      "reads the file's head, its tail and the records around the frame, not the whole file"
    );
    expect(network).toContain(
      `one frame at a time, counted as ${BRIDGE_LIMITS.autonomiFrameBytes / 1024 ** 2} MiB`
    );
    expect(network).toContain(
      '"No frame could be decoded from the file at that address"'
    );
    expect(permissionRow("autonomi.read")).toContain(
      "pictures of a video's frames, which the OS reads by streaming"
    );
  });

  it("says how an app has the OS ask before its window closes on unsaved work, in the OS's words", () => {
    const glance = section("### 1.6 The `window.os` API at a glance");
    const words = glance.replace(/\s+/g, " ");

    expect(glance).toContain(
      "`os.window.setTitle/close/resize/setPeekImage/setUnsaved`"
    );
    expect(words).toContain(
      "`window.setUnsaved` with `{ unsaved, what? }` (none: the OS asks before it closes the window while the app has unsaved work)"
    );
    expect(words).toContain(
      `"${closeUnsavedText("<window title>", "<what>")}", or without a name "${closeUnsavedText("<window title>")}"`
    );
    expect(words).toContain(
      "Tell the OS whenever what is unsaved changes, and `false` after a save."
    );
    expect(words).toContain(
      "still sends `closing` afterwards, with the window's transition to flush in"
    );
  });

  it("says what launch arguments an app gets", () => {
    const glance = section("### 1.6 The `window.os` API at a glance");

    expect(glance).toContain("as `autonomi://<address>`");
    expect(glance).toContain(
      "autonomiAddress=<address>`, for an app with\n`autonomi.read`"
    );
  });

  it("says how an app hears of an upload that ended after its window closed", () => {
    const network = section("### 1.8 Using the Autonomi network from a pack");

    expect(network).toContain("`os.autonomi.ack(requestId)`");
    expect(network).toContain("for 7 days");
    expect(network).toContain("as `uploads` in the `launch` event");
    expect(network).toContain("`os.autonomi.outcomes()`");
  });

  it("says a file uploaded before is not paid for again", () => {
    const network = section("### 1.8 Using the Autonomi network from a pack");

    expect(network).toContain("`{ address, size, known: true }`");
    expect(network).toContain("no price asked");
  });

  describe("reading the Autonomi network (RESULTS-42's corrections)", () => {
    it("says a read's cost varies with the file, with what was measured", () => {
      const network = section("### 1.8 Using the Autonomi network from a pack");

      expect(network).toContain("varies with the file");
      expect(network).toContain("139 KB picture took 1.6 MB");
      expect(network).toContain("about 2.5 times its\n  size");
      expect(network).not.toContain("about 20 MB");
    });

    it("says cancel stops the wait and the OS's write, not data already asked for", () => {
      const network = section("### 1.8 Using the Autonomi network from a pack");

      expect(network).toContain("stops the pack's wait at once");
      expect(network).toContain("the OS's writing of the result");
      expect(network).toContain("keeps arriving for a few seconds");
      expect(network).toContain("a limit of the Autonomi SDK");
    });
  });

  it("lists fullscreen as working: the OS fills the screen with the window, its strip and Exit kept", () => {
    const row = permissionRow("fullscreen");

    expect(row).toMatch(/\| Works \|$/);
    expect(row).toContain("never the app's frame");
    expect(row).toContain("a strip at the top naming the app, with Exit");
    expect(section("### 1.6 The `window.os` API at a glance")).toContain(
      "`window.setFullscreen` with `{ on }`"
    );
  });

  it("says that an OS dialog the app opens leaves full screen, so that it is seen", () => {
    expect(permissionRow("fullscreen")).toContain(
      'An OS dialog the app opens leaves full screen, so that it is seen (the file and folder picker, the price of an upload, the wallet\'s connection, "storage is full")'
    );
    expect(section("### 1.6 The `window.os` API at a glance")).toContain(
      "an OS dialog the app opens\nleaves it first"
    );
  });

  describe("folders (files.folder)", () => {
    it("lists files.folder as working: user-picked, remembered, revocable", () => {
      const row = permissionRow("files.folder");

      expect(row).toMatch(/\| Works \|$/);
      expect(row).toContain("folder picker");
      expect(row).toContain("remembered");
      expect(row).toContain("revocable");
    });

    it("shows os.folders and the grant in the API at a glance", () => {
      const glance = section("### 1.6 The `window.os` API at a glance");

      expect(glance).toContain("`os.folders.pick/granted`");
      expect(glance).toContain("`grants.folders`");
      expect(glance).toContain("`folder.fileHandle`");
    });

    it("has a Folders section with the grant, its limits and its boundary", () => {
      const folders = section("### 1.9 Folders");

      expect(folders).toContain("at most four");
      expect(folders).toContain("10,000");
      expect(folders).toContain("a file of at most 1 GB");
      expect(folders).toContain("`denied`");
      expect(folders).toContain("Forget");
    });

    it("says where a file chosen in the open dialog lies in a granted folder", () => {
      expect(section("### 1.6 The `window.os` API at a glance")).toContain(
        "that lies in a folder the app holds (1.9) also says where:\n`inFolder: { folder, path }`"
      );
      expect(section("### 1.9 Folders")).toContain(
        "(`pick.open`) that lies in a granted folder comes with\n  `inFolder: { folder, path }`"
      );
    });

    it("names AutoTube, the pack the OS comes with, as one that keeps its files this way", () => {
      expect(section("### 1.9 Folders")).toContain(
        "AutoTube, the pack the OS comes with, keeps its catalog and its\nvideos this way"
      );
    });
  });

  describe("the AutoTube pack the OS ships", () => {
    it("is among the packs you publish yourself, uploaded as the others are", () => {
      const table = section("## 2. Which packs may be uploaded")
        .split("\n")
        .find((line) => line.startsWith("| `autotube`"))
        ?.replace(/\s+/g, " ");

      expect(table).toContain("| AutoTube | MIT");
      expect(table).toContain("| self |");
      expect(section("## 6. Uploading a pack")).toContain(
        "`dx-ball`,\n`autotube`, `tic80` or `vim`"
      );
    });

    it("says that it ships, and that its bundle is the same bytes in every build", () => {
      const bundled = section(
        "### 3.6 Packs bundled from source: AutoTube, AutoMusic and DBViewer"
      );

      expect(bundled).toContain("`public/packs/autotube.zip`");
      expect(bundled).toContain("`public/packs/automusic.zip`");
      expect(bundled).toContain("`public/packs/dbviewer.zip`");
      expect(bundled).toContain(
        "The bundle is the same bytes in every build of the\nsame sources"
      );
      expect(bundled).not.toContain("PACKS_DEV=1");
    });
  });
});
