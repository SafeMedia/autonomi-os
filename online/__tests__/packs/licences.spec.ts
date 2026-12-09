/**
 * @jest-environment node
 */
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { unzipPackSync } from "utils/apps/zip";


type LicensedPack = {
  id: string;
  licence: RegExp[];
  mentions: RegExp[];
  source?: RegExp[];
};

// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const PACKS_DIR = join(ROOT, "packs");
const BUILT_DIR = join(ROOT, "public", "packs");
const LICENCE_FILES = ["LICENSE.txt", "THIRD_PARTY_NOTICES.txt", "SOURCE.txt"];
const APACHE_2 = /Apache License\s+Version 2\.0, January 2004/;
const MIT_GRANT = /Permission is hereby granted, free of charge, to any/;

const PACKS: LicensedPack[] = [
  {
    id: "classicube",
    licence: [
      /Redistribution and use in source and binary forms/,
      /Other function licenses/,
    ],
    mentions: [
      /ClassiCube 1\.3\.4/,
      /Copyright \(c\) 2014 - 2024, UnknownShadow200/,
    ],
  },
  {
    id: "cube-racer",
    licence: [/MIT License/, MIT_GRANT],
    mentions: [
      /Copyright \(c\) 2025 Dustin Brett/,
      /Copyright \(c\) 2025 Safemedia/,
    ],
  },
  {
    id: "sandspiel",
    licence: [/MIT License/, MIT_GRANT],
    mentions: [
      /9936e06b07a583aedfba9589c0cead2917f405fb/,
      /Copyright \(c\) 2018 Max Bittker/,
    ],
  },
  {
    id: "snake",
    licence: [/MIT License/, MIT_GRANT],
    mentions: [
      /Copyright \(c\) 2025 Dustin Brett/,
      /Copyright \(c\) 2025 Safemedia/,
    ],
  },
  {
    id: "supertux",
    licence: [/GNU GENERAL PUBLIC LICENSE/, /Version 3, 29 June 2007/],
    mentions: [/SuperTux 0\.7\.0/, /03137ea9c5a7386889126847b3a37b537e393f05/],
    source: [
      /Not legal advice/,
      /supertux-wasm\/tree\/03137ea9c5a7386889126847b3a37b537e393f05/,
      /SHA-256 of the archive: [\da-f]{64}/,
    ],
  },
  {
    id: "paint",
    licence: [/MIT License/, MIT_GRANT],
    mentions: [/JS Paint/, /Copyright \(c\) 2022 Isaiah Odhner/],
  },
  {
    id: "penguin-glide",
    licence: [/MIT License/, MIT_GRANT],
    mentions: [
      /Copyright \(c\) 2025 Dustin Brett/,
      /Copyright \(c\) 2025 Safemedia/,
    ],
  },
  {
    id: "pinball",
    licence: [/MIT License/, MIT_GRANT],
    mentions: [
      /Copyright \(c\) 2025 Dustin Brett/,
      /Copyright \(c\) 2025 Safemedia/,
    ],
  },
  {
    id: "kiwi-irc",
    licence: [APACHE_2, /END OF TERMS AND CONDITIONS/],
    mentions: [/Kiwi IRC 1\.6\.1/, /0d6f8dd18f2fe56a6d2cf0ab4d65f1b43aee1095/],
  },
  {
    id: "monaco",
    licence: [/The MIT License \(MIT\)/, MIT_GRANT],
    mentions: [
      /Monaco Editor 0\.32\.1/,
      /Copyright \(c\) 2016 - present Microsoft Corporation/,
    ],
  },
  {
    id: "ruffle",
    licence: [/either of/, APACHE_2, MIT_GRANT],
    mentions: [
      /nightly 2024-12-29/,
      /0b296b58e82f84575b2f84459c9476b1081e449f/,
      /Copyright \(c\) 2018 Ruffle LLC/,
    ],
  },
  {
    id: "tic80",
    licence: [/MIT License/, MIT_GRANT],
    mentions: [/1\.1\.2837/, /Copyright \(c\) 2017 Vadim Grigoruk/],
    source: [
      /Not legal advice/,
      /github\.com\/nesbox\/TIC-80\/tree\/v1\.1\.2837/,
      /github\.com\/nesbox\/blip-buf\/tree\/330226d9b55ecbeea644e17b5e0f096a165ca07e/,
    ],
  },
  {
    id: "tinymce",
    licence: [/MIT License/, MIT_GRANT],
    mentions: [
      /TinyMCE 6\.7\.0/,
      /Copyright \(c\) 2022 Ephox Corporation DBA Tiny Technologies, Inc\./,
    ],
  },
  {
    id: "vim",
    licence: [
      /VIM LICENSE/,
      /There are no restrictions on distributing unmodified copies of Vim/,
      /GNU GENERAL PUBLIC LICENSE\s+Version 2, June 1991/,
      MIT_GRANT,
    ],
    mentions: [
      /14190cb9ce8bb61d8e67fb90b1e36eb7e779deac/,
      /Copyright \(c\) 2013 Lu Wang/,
      /Copyright Bram Moolenaar et al\./,
    ],
    source: [
      /Not legal advice/,
      /github\.com\/coolwanglu\/vim\.js\/tree\/14190cb9ce8bb61d8e67fb90b1e36eb7e779deac/,
      /github\.com\/coolwanglu\/vim\.js\/tree\/gh-pages\/emterpreter/,
      /Vim 7\.4 with patches 1 to 103/,
    ],
  },
];

const packFile = (id: string, name: string): string =>
  join(PACKS_DIR, id, name);

const readText = (id: string, name: string): string =>
  existsSync(packFile(id, name))
    ? readFileSync(packFile(id, name), "utf8").replaceAll("\r\n", "\n")
    : "";

const unmatched = (text: string, patterns: RegExp[]): string[] =>
  patterns
    .filter((pattern) => !pattern.test(text))
    .map((pattern) => pattern.source);

const staleInZip = (id: string): string[] => {
  const zipPath = join(BUILT_DIR, `${id}.zip`);

  if (!existsSync(zipPath)) return [];

  const { files } = unzipPackSync(new Uint8Array(readFileSync(zipPath)));

  return LICENCE_FILES.filter((name) => existsSync(packFile(id, name))).filter(
    (name) => {
      const built = files.get(name);

      return (
        !built || !Buffer.from(built).equals(readFileSync(packFile(id, name)))
      );
    }
  );
};

const REPOSITORY_LICENCE = readFileSync(join(ROOT, "LICENSE"), "utf8")
  .replaceAll("\r\n", "\n")
  .trim();

describe.each(PACKS)("licence files of the $id pack", (pack) => {
  it("has a LICENSE.txt that holds its licence text", () => {
    const text = readText(pack.id, "LICENSE.txt");

    expect(text.trim().length).toBeGreaterThan(1000);
    expect(unmatched(text, pack.licence)).toStrictEqual([]);
  });

  it("names the upstream version and keeps its copyright lines", () => {
    expect(
      unmatched(readText(pack.id, "LICENSE.txt"), pack.mentions)
    ).toStrictEqual([]);
  });

  it("has third-party notices that end with the pack's own licence", () => {
    const notices = readText(pack.id, "THIRD_PARTY_NOTICES.txt").trim();

    expect(notices.length).toBeGreaterThan(REPOSITORY_LICENCE.length);
    expect(notices.endsWith(REPOSITORY_LICENCE)).toBe(true);
  });

  it("says where the source of its copyleft parts is", () => {
    const source = readText(pack.id, "SOURCE.txt");

    expect(source === "").toBe(pack.source === undefined);
    expect(unmatched(source, pack.source ?? [])).toStrictEqual([]);
  });

  it("ships the same licence files in its built zip, if one is built", () => {
    expect(staleInZip(pack.id)).toStrictEqual([]);
  });
});

describe("uploadable packs", () => {
  it("each of the six has its licence files where the builder takes them from", () => {
    expect(
      PACKS.filter(
        ({ id, source }) =>
          !existsSync(packFile(id, "LICENSE.txt")) ||
          (source !== undefined && !existsSync(packFile(id, "SOURCE.txt")))
      ).map(({ id }) => id)
    ).toStrictEqual([]);
  });

  it("vim, whose build names GPL parts, has its SOURCE.txt", () => {
    expect(existsSync(packFile("vim", "SOURCE.txt"))).toBe(true);
  });
});
