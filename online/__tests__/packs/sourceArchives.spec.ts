/**
 * @jest-environment node
 */
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import {
  parseSourceArchives,
  type SourceArchive,
} from "components/apps/AppStore/sourceArchives";


// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../..");
const LIST = join(ROOT, "packs/sources.json");
const SERVED = join(ROOT, "public/packs/sources.json");
const NOTICES: Record<string, string> = {
  kolibrios: "public/System/kolibrios.SOURCE.txt",
  "linux-bin": "public/System/linux.bin.SOURCE.txt",
  supertux: "packs/supertux/SOURCE.txt",
  tic80: "packs/tic80/SOURCE.txt",
  vim: "packs/vim/SOURCE.txt",
};
const IMAGES: { id: string; licenses: string }[] = [
  { id: "linux-bin", licenses: "public/System/linux.bin.LICENSES.txt" },
  { id: "kolibrios", licenses: "public/System/kolibrios.LICENSES.txt" },
];
const SHA_LINE = "SHA-256 of the archive: ";
const ADDRESS_LINE = "Autonomi address of the source archive: ";

const noticeOf = (
  file: string,
  fileName: string
): { address: string; sha256: string; text: string } => {
  const text = readFileSync(join(ROOT, file), "utf8");
  const lines = text.split(/\r?\n/);
  const at = lines.indexOf(`Archive: ${fileName}`);

  expect(at).toBeGreaterThan(-1);
  expect(lines[at + 1]).toMatch(new RegExp(`^${SHA_LINE}[a-f0-9]{64}$`));
  expect(lines[at + 2]).toMatch(new RegExp(`^${ADDRESS_LINE}[a-f0-9]{64}$`));

  return {
    address: lines[at + 2].slice(ADDRESS_LINE.length),
    sha256: lines[at + 1].slice(SHA_LINE.length),
    text,
  };
};

const listed = JSON.parse(readFileSync(LIST, "utf8")) as unknown;
const archives = parseSourceArchives(listed);

const isCrlf = (text: string): boolean =>
  text.includes("\r\n") && !text.replace(/\r\n/g, "").includes("\n");

describe("the source archives the App Store lists", () => {
  it("are all kept by the store's own validation", () => {
    expect(Array.isArray(listed)).toBe(true);
    expect(archives).toHaveLength((listed as unknown[]).length);
    expect(archives.map(({ id }) => id).sort()).toStrictEqual(
      Object.keys(NOTICES).sort()
    );
  });

  it.each(
    archives.map((archive): [string, SourceArchive] => [archive.id, archive])
  )(
    "%s: its SOURCE.txt names the same archive, checksum and address",
    (id, { autonomi, fileName, sha256 }) => {
      const notice = noticeOf(NOTICES[id], fileName);

      expect(notice.sha256).toBe(sha256);
      expect(notice.address).toBe(autonomi);
    }
  );

  it("is served as it is, once the pack build has copied it", () => {
    if (!existsSync(SERVED)) return;

    expect(readFileSync(SERVED, "utf8")).toBe(readFileSync(LIST, "utf8"));
  });

  it("names every text without a machine's path or its owner", () => {
    const text = readFileSync(LIST, "utf8");

    expect(text).not.toMatch(/\/Users\/|\/home\/|C:\\/i);
  });
});

describe.each(IMAGES)("the $id image's notice", ({ id, licenses }) => {
  const archiveOf = (): SourceArchive => {
    const archive = archives.find((candidate) => candidate.id === id);

    if (!archive) throw new Error(`${id} is not listed`);

    return archive;
  };

  it("states the size the store shows", () => {
    const { fileName, size } = archiveOf();
    const { text } = noticeOf(NOTICES[id], fileName);

    expect(text).toContain(`It is ${size.toLocaleString("en-US")} bytes`);
  });

  it("says the App Store downloads the archive", () => {
    const { text } = noticeOf(NOTICES[id], archiveOf().fileName);

    expect(text).toMatch(/App Store/);
    expect(text).toMatch(/Source code/);
  });

  it("keeps its CRLF line endings, as does the file of license texts beside it, which it names", () => {
    const notice = readFileSync(join(ROOT, NOTICES[id]), "utf8");
    const texts = readFileSync(join(ROOT, licenses), "utf8");

    expect([isCrlf(notice), isCrlf(texts)]).toStrictEqual([true, true]);
    expect(notice).toContain(licenses.slice("public/System/".length));
    expect(texts).toContain(NOTICES[id].slice("public/System/".length));
  });
});

describe("the KolibriOS image's notice and licenses", () => {
  const notice = readFileSync(join(ROOT, NOTICES.kolibrios), "utf8");
  const texts = readFileSync(
    join(ROOT, "public/System/kolibrios.LICENSES.txt"),
    "utf8"
  );

  it("say which image file they belong to: the KolibriOS.img the library saves, upstream's file byte for byte", () => {
    expect(notice).toMatch(/^KolibriOS image \(KolibriOS\.img\)/);
    expect(notice).toContain("kolibrios-0.7.7.0-9261-g8d5545ae-en_US.img");
    expect(texts).toMatch(/^KolibriOS image \(KolibriOS\.img\)/);
  });

  it("disclose the files of the image whose source or license is not known", () => {
    const named = ["LIB/KMENU.OBJ", "NETWORK/KNMAP", "GAMES/DESCENT"].map(
      (file) => notice.includes(file)
    );

    expect(named).toStrictEqual([true, true, true]);
    expect(notice).toMatch(
      /FONTS\/TAHOMA\.KF, for which no origin\r\n\s*or license is stated/
    );
  });

  it("hold the GPL-2.0 text and the notices of the LGPL, BSD and public-domain parts", () => {
    const wanted = [
      "GNU GENERAL PUBLIC LICENSE",
      "Version 2, June 1991",
      "GNU LESSER GENERAL PUBLIC LICENSE",
      "BSD 2-Clause License",
      "3-Clause BSD License",
      "released to the public domain by the author",
    ];

    expect(wanted.filter((text) => !texts.includes(text))).toStrictEqual([]);
  });
});
