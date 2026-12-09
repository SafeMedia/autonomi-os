/**
 * @jest-environment node
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import * as sounds from "scripts/generateSounds";


type Wav = {
  bitsPerSample: number;
  channels: number;
  dataSizeOk: boolean;
  format: number;
  rate: number;
  riffSizeOk: boolean;
  samples: Int16Array;
  tags: string;
};

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");

const text = (path: string): string =>
  readFileSync(join(ROOT, path), "utf8").replaceAll("\r\n", "\n");

const REPOSITORY_LICENCE = text("LICENSE").trim();

const parseWav = (bytes: Buffer): Wav => {
  const samples = new Int16Array((bytes.length - 44) / 2);

  samples.forEach((_, index) => {
    samples[index] = bytes.readInt16LE(44 + index * 2);
  });

  return {
    bitsPerSample: bytes.readUInt16LE(34),
    channels: bytes.readUInt16LE(22),
    dataSizeOk: bytes.readUInt32LE(40) === bytes.length - 44,
    format: bytes.readUInt16LE(20),
    rate: bytes.readUInt32LE(24),
    riffSizeOk: bytes.readUInt32LE(4) === bytes.length - 8,
    samples,
    tags: `${bytes.toString("ascii", 0, 4)} ${bytes.toString("ascii", 8, 16)} ${bytes.toString("ascii", 36, 40)}`,
  };
};

describe("screen savers", () => {
  it("keeps 3D Pipes and nothing else in /System", () => {
    expect(
      readdirSync(join(ROOT, "public/System")).filter((name) =>
        name.endsWith(".xscr")
      )
    ).toStrictEqual(["3D Pipes.xscr"]);
  });

  it("no longer credits the deleted ones", () => {
    expect(text("public/CREDITS.md")).not.toMatch(/3D-?\s?Flower ?Box|3D Maze/);
  });
});

describe("our own sounds", () => {
  it("ships exactly what scripts/generateSounds.js makes", () => {
    expect(sounds.staleSounds().map(({ path }) => path)).toStrictEqual([]);
  });

  it.each(
    (sounds.SOUNDS as { name: string; path: string; seconds: number }[]).map(
      (sound) => [sound.name, sound] as const
    )
  )(
    "%s is a 16-bit mono 44.1 kHz PCM WAV of the planned length",
    (_, sound) => {
      const { samples, ...header } = parseWav(
        readFileSync(join(ROOT, sound.path))
      );

      expect(header).toStrictEqual({
        bitsPerSample: 16,
        channels: 1,
        dataSizeOk: true,
        format: 1,
        rate: 44_100,
        riffSizeOk: true,
        tags: "RIFF WAVEfmt  data",
      });
      expect(samples).toHaveLength(Math.round(44_100 * sound.seconds));
    }
  );

  it.each(
    (sounds.SOUNDS as { name: string; path: string }[]).map(
      (sound) => [sound.name, sound] as const
    )
  )(
    "%s is clearly audible, never clips, and starts and ends in silence",
    (_, sound) => {
      const { samples } = parseWav(readFileSync(join(ROOT, sound.path)));
      const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);

      expect(peak).toBeGreaterThan(4000);
      expect(peak).toBeLessThan(32_767);
      expect(samples[0]).toBe(0);
      expect(Math.abs(samples.at(-1) ?? 0)).toBeLessThan(50);
    }
  );

  it("writes the same bytes into another folder on request", () => {
    const dir = mkdtempSync(join(tmpdir(), "sounds-"));

    try {
      const written = sounds.generateSounds({ outDir: dir });

      expect(
        written.map(({ file }) => file.slice(dir.length + 1))
      ).toStrictEqual(["chord.wav"]);
      expect(
        written.every(({ bytes, file }) => readFileSync(file).equals(bytes))
      ).toBe(true);
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });

  it("is what Paint's message box plays", () => {
    expect(text("apps/jspaint/src/msgbox.js")).toContain(
      'fetch("audio/chord.wav")'
    );
  });

  it("is credited as made for Autonomi OS, under the MIT License", () => {
    expect(text("public/CREDITS.md")).toMatch(
      /chord\.wav[\s\S]*scripts\/generateSounds\.js[\s\S]*MIT License/
    );
  });
});

describe("the Messenger app, removed on 2026-10-11", () => {
  const LEFT_OVER = [
    "components/apps/Messenger",
    "public/Program Files/Messenger",
    "public/Users/Public/Start Menu/Messenger.url",
    "icons/fluent/speech_balloon_color.svg",
    "icons/fluent/speech_balloon_flat.svg",
    ...[16, 32, 48, 96, 144].flatMap((size) =>
      ["png", "webp"].map(
        (format) => `public/System/Icons/${size}x${size}/messenger.${format}`
      )
    ),
  ];

  it("has left no files behind", () => {
    expect(
      LEFT_OVER.filter((path) => existsSync(join(ROOT, path)))
    ).toStrictEqual([]);
  });

  it("is no longer an app, a dependency or a credit", () => {
    const { dependencies } = JSON.parse(text("package.json")) as {
      dependencies: Record<string, string>;
    };

    expect(Object.keys(dependencies)).not.toContain("nostr-tools");
    expect(text("contexts/process/directory.ts")).not.toMatch(/Messenger/);
    expect(text("public/CREDITS.md")).not.toMatch(
      /Messenger|nostr|notification\.wav/i
    );
  });
});

describe("notices of the Kiwi IRC pack", () => {
  const notices = text("packs/kiwi-irc/THIRD_PARTY_NOTICES.txt");

  it("give the W3C Software and Document licence that intersection-observer names, in full", () => {
    const entry = notices.slice(
      notices.indexOf("\nintersection-observer 0.12.0\n")
    );

    expect(entry).toMatch(
      /This work is being provided by the copyright holders under the following\nlicense\./
    );
    expect(entry).toMatch(
      /The full text of this NOTICE in a location viewable/
    );
    expect(entry).toMatch(
      /Copyright © \[YEAR\] W3C® \(MIT, ERCIM, Keio, Beihang\)\./
    );
    expect(entry).toMatch(
      /Title to copyright in this work will at all times remain with\ncopyright holders\./
    );
    expect(notices).not.toMatch(/not reproduced/i);
  });

  it("still end with the repository's licence", () => {
    expect(notices.trim().endsWith(REPOSITORY_LICENCE)).toBe(true);
  });
});

describe("notices of the Ruffle pack", () => {
  const notices = text("packs/ruffle/THIRD_PARTY_NOTICES.txt");
  const part2 = notices.slice(
    notices.indexOf("2. Crates in this build that the table does not name\n="),
    notices.indexOf("3. npm packages compiled into ruffle.js\n=")
  );
  const entries = part2.split(`\n${"-".repeat(78)}\n`).slice(1);
  const CRATES = [
    "anyhow 1.0.95",
    "chardetng 0.1.17",
    "codespan-reporting 0.11.1",
    "concurrent-queue 2.5.0",
    "event-listener 5.3.1",
    "fdeflate 0.3.7",
    "fluent-bundle 0.15.3",
    "fluent-langneg 0.13.0",
    "fluent-syntax 0.11.1",
    "fluent-templates 0.12.0",
    "gloo-net 0.6.0",
    "id3 1.16.0",
    "intl_pluralrules 7.0.2",
    "lru 0.12.5",
    "num-bigint 0.4.6",
    "realfft 3.4.0",
    "regress 0.10.1",
    "serde-wasm-bindgen 0.6.5",
    "sharded-slab 0.1.7",
    "simple_asn1 0.6.2",
    "symphonia-bundle-mp3 0.5.4",
    "symphonia-codec-aac 0.5.4",
    "symphonia-core 0.5.4",
    "tinystr 0.7.6",
    "tracing-log 0.2.0",
    "tracing-subscriber 0.3.19",
    "tracing-wasm 0.2.1",
    "type-map 0.5.0",
    "unic-char-range 0.9.0",
    "unic-segment 0.9.0",
    "wasm-streams 0.4.2",
    "wgpu-hal 23.0.1",
    "zip 2.2.2",
  ];
  const GIT = [
    ["h263-rs", "07468962d9c57c0780f3e9abf046186f5be58a26"],
    ["jpegxr", "2a429b0d71ab416e10b73d4dbdcf34cfe2900395"],
    ["nellymoser", "754b1184037aa9952a907107284fb73897e26adc"],
    ["nihav-vp6", "83c7e1094d603d9fc1212d39d99abb17f3a3226b"],
    ["rust-flash-lso", "a5e938d9bb1909095f2340c2435867f6aae930b0"],
  ];
  const POINTER =
    /: the (?:MIT licence|Apache License 2\.0|ISC licence|Mozilla Public License 2\.0) in part 1, word for word/;
  const QUOTED = /\n\[[^\]\n]+\]\n\n/;
  const NONE_PUBLISHED = /No copyright\s+line\s+is\s+published/;

  it("have one entry per crates.io crate and per git repository", () => {
    expect(entries).toHaveLength(CRATES.length + GIT.length);
  });

  it.each(CRATES.map((crate, index) => [crate, index] as const))(
    "name %s with its licence, package and checksum",
    (crate, index) => {
      const [name, version] = crate.split(" ");
      const escaped = version.replaceAll(".", String.raw`\.`);

      expect(entries[index].split("\n").slice(0, 3)).toStrictEqual([
        crate,
        expect.stringMatching(/^Licence \(Cargo\.toml\): \S/),
        expect.stringMatching(
          new RegExp(
            `^From: https://static\\.crates\\.io/crates/${name}/${name}-${escaped}\\.crate \\(sha256 [0-9a-f]{64}, as in Ruffle's Cargo\\.lock\\)$`
          )
        ),
      ]);
    }
  );

  it.each(GIT.map(([repo, commit], index) => [repo, commit, index] as const))(
    "name the git repository %s at its pinned commit",
    (repo, commit, index) => {
      expect(entries[CRATES.length + index]).toContain(
        `From: https://github.com/ruffle-rs/${repo} at commit ${commit}`
      );
    }
  );

  it("give each crate's licence: a text of part 1, the file in full, or that none is published", () => {
    expect(
      entries
        .filter(
          (entry) =>
            !POINTER.test(entry) &&
            !QUOTED.test(entry) &&
            !NONE_PUBLISHED.test(entry)
        )
        .map((entry) => entry.split("\n")[0])
    ).toStrictEqual([]);
    expect(part2).not.toMatch(/were not checked/);
  });

  it("say where the MPL-licensed crates' source is", () => {
    const mpl = entries.filter((entry) =>
      entry.includes("Licence (Cargo.toml): MPL-2.0")
    );

    expect(mpl).toHaveLength(3);
    expect(
      mpl.filter((entry) => !entry.includes("Source code: the MPL asks"))
    ).toStrictEqual([]);
  });

  it("still end with the repository's licence", () => {
    expect(notices.trim().endsWith(REPOSITORY_LICENCE)).toBe(true);
  });
});

describe("packs their owners publish", () => {
  it.each(["dx-ball", "quake3"])(
    "%s carries the licence of our own files at the end of its notices",
    (id) => {
      const notices = text(`packs/${id}/THIRD_PARTY_NOTICES.txt`);

      expect(notices).toMatch(/The pack's own files/);
      expect(notices).toMatch(/not covered here/);
      expect(notices.trim().endsWith(REPOSITORY_LICENCE)).toBe(true);
    }
  );
});

describe("the licence documents", () => {
  const DX_BALL_TERMS =
    "You may freely distribute this game so long as it's not sold for profit without the author's written consent.";

  it("quote DX-Ball's own terms as its menu shows them", () => {
    expect(text("apps/DX-Ball/game.js")).toContain(DX_BALL_TERMS);
    expect(
      ["LICENCE_REVIEW.md", "CONTENT_REPLACEMENT_PLAN.md"]
        .map((file) => join(ROOT, "..", "documentation", file))
        .filter(
          (path) =>
            existsSync(path) &&
            !readFileSync(path, "utf8")
              .replaceAll("\r\n", "\n")
              .replaceAll(/\n> |\n/g, " ")
              .includes(DX_BALL_TERMS)
        )
    ).toStrictEqual([]);
  });

  it("keep kits/ and sources/ out of Docker images and git", () => {
    const { scripts } = JSON.parse(text("package.json")) as {
      scripts: Record<string, string>;
    };

    expect(text(".dockerignore").split("\n")).toStrictEqual(
      expect.arrayContaining(["kits", "sources"])
    );
    expect(text(".gitignore").split("\n")).toStrictEqual(
      expect.arrayContaining(["/kits/", "/sources/"])
    );
    expect(scripts["build:sources"]).toBe("node scripts/buildSources.js");
  });
});
