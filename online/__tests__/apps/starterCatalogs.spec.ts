/**
 * @jest-environment node
 */
import { createHash } from "crypto";
import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import * as addressCatalogScript from "scripts/addressCatalog";
import * as catalogsIndexScript from "scripts/catalogsIndex";
import {
  MAX_COVER_LENGTH,
  parseCatalog as parseMusic,
  serializeCatalog as serializeMusic,
} from "apps/automusic/catalog";
import {
  type Catalog,
  GAME_SYSTEMS,
  MAX_CATALOG_BYTES,
  parseCatalogText,
  PROGRAM_PLATFORMS,
  serializeCatalog,
  SYSTEM_FORMATS,
} from "components/apps/CatalogCrafter/kinds";
import { LINUX_ADDRESS, LINUX_ITEM } from "components/apps/V86/config";
import { parseDefaultCatalogsIndex } from "utils/apps/defaultCatalogs";
import { OFFICIAL_PACK_KEYS } from "utils/apps/officialKeys";


const FOLDER = join(process.cwd(), "public/catalogs");
const MUSIC = join(FOLDER, "automusic/free-music.json");
const FLASH = "ruffle/open-flash.json";
const GAMES = "Emulator/homebrew-games.json";
const PROGRAMS = "BoxedWine/open-source-programs.json";
const DOCUMENTS = "PDF/open-library.json";
const SYSTEMS = "V86/open-systems.json";
const ADDRESS = /^[\da-f]{64}$/;
const LICENCE_LINE = /\nLicence: [^\n]+\. By /;
const SOURCE_LINE = /\nSource: Autonomi [\da-f]{64} \([^\n)]+\)\./;
const KOLIBRIOS_ADDRESS =
  "56a569c4bc2a29640795e604ab52c993cd471a19a81af0588cb5b21f620c789a";
const IMAGE_NOTICES: [string, string][] = [
  ["public/System/kolibrios.SOURCE.txt", KOLIBRIOS_ADDRESS],
  ["public/System/linux.bin.SOURCE.txt", LINUX_ADDRESS],
];

const textOf = (file: string): string =>
  readFileSync(join(FOLDER, file), "utf8").replaceAll("\r\n", "\n");

const fileOf = (name: string): string =>
  readFileSync(join(process.cwd(), name), "utf8");

const catalogOf = (file: string): Catalog => {
  const parsed = parseCatalogText(textOf(file));

  if ("problem" in parsed) throw new Error(`${file}: ${parsed.problem}`);

  return parsed.catalog;
};

const addressesOf = (catalog: Catalog): string[] =>
  catalog.items.map(({ source }) =>
    "address" in source ? source.address : ""
  );

describe.each([
  [GAMES, "games", "Homebrew games"],
  [PROGRAMS, "programs", "Open-source programs"],
  [DOCUMENTS, "documents", "Open library"],
  [FLASH, "flash", "Open Flash"],
])("the starter catalog %s", (file, kind, title) => {
  it("parses as a catalog of its kind, under its title", () => {
    const catalog = catalogOf(file);

    expect(catalog.kind).toBe(kind);
    expect(catalog.title).toBe(title);
    expect(catalog.items.length).toBeGreaterThan(0);
  });

  it("is what the Catalog Crafter writes, within the size it keeps", () => {
    const text = textOf(file);

    expect(serializeCatalog(catalogOf(file))).toBe(text);
    expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(
      MAX_CATALOG_BYTES
    );
  });

  it("names each file once, by its Autonomi address, with its size", () => {
    const catalog = catalogOf(file);
    const addresses = addressesOf(catalog);

    expect(addresses.every((address) => ADDRESS.test(address))).toBe(true);
    expect(new Set(addresses).size).toBe(addresses.length);
    expect(
      catalog.items.every(({ size }) => typeof size === "number" && size > 0)
    ).toBe(true);
  });

  it("says each item's licence and author in its description", () => {
    expect(
      catalogOf(file).items.every(({ description }) =>
        LICENCE_LINE.test(description ?? "")
      )
    ).toBe(true);
  });
});

describe("the starter games", () => {
  it("each name a system the emulator plays", () => {
    expect(
      catalogOf(GAMES).items.every(({ fields }) =>
        (GAME_SYSTEMS as readonly unknown[]).includes(fields.system)
      )
    ).toBe(true);
  });
});

describe("the starter programs", () => {
  it("each name a platform BoxedWine runs, a version and a zip", () => {
    const { items } = catalogOf(PROGRAMS);

    expect(
      items.every(({ fields }) =>
        (PROGRAM_PLATFORMS as readonly unknown[]).includes(fields.platform)
      )
    ).toBe(true);
    expect(
      items.every(({ fields }) => typeof fields.version === "string")
    ).toBe(true);
    expect(
      items.every(({ contentType }) => contentType === "application/zip")
    ).toBe(true);
  });
});

describe("the starter systems", () => {
  it("are what the Catalog Crafter writes, under their title", () => {
    const catalog = catalogOf(SYSTEMS);

    expect([catalog.kind, catalog.title]).toStrictEqual([
      "systems",
      "Open systems",
    ]);
    expect(serializeCatalog(catalog)).toBe(textOf(SYSTEMS));
  });

  it("each name a format Virtual x86 boots, a version and a year", () => {
    const { items } = catalogOf(SYSTEMS);

    expect(
      items.every(({ fields }) =>
        (SYSTEM_FORMATS as readonly unknown[]).includes(fields.format)
      )
    ).toBe(true);
    expect(
      items.every(
        ({ fields }) =>
          typeof fields.version === "string" && typeof fields.year === "number"
      )
    ).toBe(true);
  });

  it("start with KolibriOS, a floppy image on Autonomi booted as a disk image, its size the image's, which says what it is and where its source is", () => {
    const [kolibrios] = catalogOf(SYSTEMS).items;

    expect([
      kolibrios.title,
      kolibrios.source,
      kolibrios.fields.format,
      kolibrios.size,
      kolibrios.fields.version,
    ]).toStrictEqual([
      "KolibriOS",
      { address: KOLIBRIOS_ADDRESS },
      "img",
      1_474_560,
      "0.7.7.0+9261-g8d5545ae",
    ]);
    expect(KOLIBRIOS_ADDRESS).toMatch(ADDRESS);
    expect(kolibrios.description).toMatch(
      /^KolibriOS 0\.7\.7\.0\+9261-g8d5545ae, the English nightly build of November 17, 2026: .*a graphical desktop with mouse and keyboard/
    );
    expect(kolibrios.description).toMatch(
      /Downloaded from Autonomi into your disk-image folder the first time it boots \(1\.4 MB\), and kept there/
    );
    expect(kolibrios.description).toMatch(
      /\nLicense: GPL-2\.0 .*; its source is in the App Store under Source code\.$/
    );
  });

  it("list Linux second, on Autonomi at the address Virtual x86 and the Terminal hold, booted as a Linux kernel, its size the image's", () => {
    const [, linux] = catalogOf(SYSTEMS).items;

    expect([
      linux.title,
      linux.source,
      linux.fields.format,
      linux.size,
    ]).toStrictEqual([
      LINUX_ITEM.title,
      { address: LINUX_ADDRESS },
      LINUX_ITEM.system,
      5_166_352,
    ]);
    expect(LINUX_ADDRESS).toMatch(ADDRESS);
    expect(linux.description).toMatch(
      /^Buildroot 2020\.05 with Linux 5\.6\.15 \(i386\)/
    );
  });

  it("name each image at the address its notice beside the OS's files states", () => {
    expect(
      IMAGE_NOTICES.map(([file, address]) =>
        readFileSync(join(process.cwd(), file), "utf8").includes(
          `Autonomi address of the image: ${address}`
        )
      )
    ).toStrictEqual([true, true]);
  });

  it("name no file of the OS: it ships no operating system image, and the Linux it shipped before is gone", () => {
    expect(
      catalogOf(SYSTEMS).items.every(({ source }) => "address" in source)
    ).toBe(true);
    expect(existsSync(join(process.cwd(), "public/System/linux.bin"))).toBe(
      false
    );
  });
});

const jpegWidth = (bytes: Buffer): number => {
  for (let at = 2; at + 9 < bytes.length;) {
    if (bytes[at] !== 0xff) return 0;

    const marker = bytes[at + 1];

    if (marker >= 0xc0 && marker <= 0xc2) return bytes.readUInt16BE(at + 7);

    at += 2 + bytes.readUInt16BE(at + 2);
  }

  return 0;
};

describe("the starter documents", () => {
  it("each name a licence, an author and a PDF", () => {
    const { items } = catalogOf(DOCUMENTS);

    expect(
      items.every(({ fields }) => typeof fields.licence === "string")
    ).toBe(true);
    expect(items.every(({ fields }) => typeof fields.author === "string")).toBe(
      true
    );
    expect(
      items.every(({ contentType }) => contentType === "application/pdf")
    ).toBe(true);
  });

  it("each have their first page as a JPEG cover, 240 pixels wide", () => {
    const JPEG = "data:image/jpeg;base64,";
    const widths = catalogOf(DOCUMENTS).items.map(({ image }) =>
      typeof image === "string" && image.startsWith(JPEG)
        ? jpegWidth(Buffer.from(image.slice(JPEG.length), "base64"))
        : 0
    );

    expect(widths).toHaveLength(96);
    expect(new Set(widths)).toStrictEqual(new Set([240]));
  });
});

describe("the starter Flash files", () => {
  it("each name a licence, an author, a year and a SWF", () => {
    const { items } = catalogOf(FLASH);

    expect(
      items.every(({ fields }) => typeof fields.licence === "string")
    ).toBe(true);
    expect(items.every(({ fields }) => typeof fields.author === "string")).toBe(
      true
    );
    expect(items.every(({ fields }) => typeof fields.year === "number")).toBe(
      true
    );
    expect(
      items.every(
        ({ contentType }) => contentType === "application/x-shockwave-flash"
      )
    ).toBe(true);
  });

  it("each have a JPEG cover in the catalog", () => {
    expect(
      catalogOf(FLASH).items.every(
        ({ image }) =>
          typeof image === "string" &&
          image.startsWith("data:image/jpeg;base64,")
      )
    ).toBe(true);
  });

  it("name the source of each GPL file by its address", () => {
    const gpl = catalogOf(FLASH).items.filter(({ fields }) =>
      String(fields.licence).startsWith("GPL")
    );

    expect(gpl.length).toBeGreaterThan(0);
    expect(
      gpl.every(({ description }) => SOURCE_LINE.test(description ?? ""))
    ).toBe(true);
  });

  it("are listed as the Flash Player reads a catalog", () => {
    const json = JSON.parse(textOf(FLASH)) as {
      kind: unknown;
      movies: { source?: { address?: unknown }; title?: unknown }[];
      version: unknown;
    };

    expect(json.version).toBe(1);
    expect(json.kind).toBe("flash");
    expect(
      json.movies.every(
        ({ source, title }) =>
          typeof title === "string" && typeof source?.address === "string"
      )
    ).toBe(true);
  });
});

const musicText = (): string =>
  readFileSync(MUSIC, "utf8").replaceAll("\r\n", "\n");

const music = (): Exclude<
  ReturnType<typeof parseMusic>,
  { problem: string }
>["catalog"] => {
  const parsed = parseMusic(musicText());

  if ("problem" in parsed) {
    throw new Error(`free-music.json: ${parsed.problem}`);
  }

  return parsed.catalog;
};

describe("the starter songs", () => {
  it("are what AutoMusic writes, read back as written", () => {
    expect(serializeMusic(music())).toBe(musicText());
  });

  it("each name a file on the Autonomi network, once, with its size, its length and an audio type", () => {
    const { tracks } = music();
    const addresses = tracks.map(({ source }) =>
      "address" in source ? source.address : ""
    );

    expect(addresses.every((address) => ADDRESS.test(address))).toBe(true);
    expect(new Set(addresses).size).toBe(tracks.length);
    expect(
      tracks.every(
        ({ contentType, duration, size }) =>
          (contentType ?? "").startsWith("audio/") &&
          (size ?? 0) > 0 &&
          (duration ?? 0) > 0
      )
    ).toBe(true);
  });

  it("are in three playlists, every song in one, without the test file the starter had", () => {
    const { playlists, tracks } = music();

    expect(playlists.map(({ title }) => title)).toStrictEqual([
      "Classical",
      "Instrumental",
      "Songs",
    ]);
    expect(
      playlists.flatMap(({ tracks: listed }) => listed).sort()
    ).toStrictEqual(tracks.map(({ id }) => id).sort());
    expect(tracks.map(({ title }) => title)).not.toContain("Three tones");
  });

  it("give their albums small JPEG covers", () => {
    const { albums } = music();

    expect(albums.length).toBeGreaterThan(0);
    expect(
      albums.every(
        ({ cover }) =>
          typeof cover === "string" &&
          cover.startsWith("data:image/jpeg;base64,") &&
          cover.length < MAX_COVER_LENGTH
      )
    ).toBe(true);
  });
});

const { catalogsIndex, indexText } = catalogsIndexScript as unknown as {
  catalogsIndex: (
    folder?: string,
    warn?: (text: string) => void,
    uploads?: Record<
      string,
      { address: string; pointer?: string; sha256: string }
    >
  ) => unknown;
  indexText: (index: unknown) => string;
};

type IndexEntry = {
  app: string;
  autonomi?: string;
  id: string;
  kind: string;
  path: string;
  sha256: string;
  size: number;
  title: string;
};

const index = (): { catalogs: IndexEntry[]; version: number } =>
  JSON.parse(readFileSync(join(FOLDER, "index.json"), "utf8")) as {
    catalogs: IndexEntry[];
    version: number;
  };

const filesIn = (at = ""): string[] =>
  readdirSync(join(FOLDER, at), { withFileTypes: true }).flatMap((entry) => {
    const path = at ? `${at}/${entry.name}` : entry.name;

    if (entry.isDirectory()) return filesIn(path);

    return path.endsWith(".json") ? [path] : [];
  });

describe("the starter addresses", () => {
  const ADDRESSES = "AutonomiBrowser/known-addresses.json";
  const EXAMPLES = [
    "a498aa8b3c89e98a80edd85a4609fbf870a12dabca68225e8908f0d1c16d22f8",
    "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b",
    "711c7e20006ff3e0ac6c1f3063286a0c1a3e4c409642e8c526173fa60bb7078a",
    "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c",
  ];
  const OTHERS = [
    GAMES,
    PROGRAMS,
    DOCUMENTS,
    FLASH,
    SYSTEMS,
    "automusic/free-music.json",
    "autotube/free-videos.json",
  ];

  it("are what scripts/addressCatalog.js writes: an addresses catalog, Known addresses, as the Catalog Crafter writes one", () => {
    const packs = JSON.parse(
      readFileSync(join(process.cwd(), "public/packs/index.json"), "utf8")
    ) as { file?: string; publicKey?: string }[];

    if (
      packs.some(
        ({ file, publicKey }) =>
          file !== undefined && !OFFICIAL_PACK_KEYS.includes(publicKey ?? "")
      )
    ) {
      return;
    }

    const written = addressCatalogScript.catalogText(
      addressCatalogScript.addressCatalog()
    );
    const catalog = catalogOf(ADDRESSES);

    expect(
      readFileSync(join(FOLDER, ADDRESSES), "utf8").replaceAll("\r\n", "\n")
    ).toBe(written.replaceAll("\r\n", "\n"));
    expect([catalog.kind, catalog.title]).toStrictEqual([
      "addresses",
      "Known addresses",
    ]);
    expect(serializeCatalog(catalog)).toBe(textOf(ADDRESSES));
  });

  it("list every public file the OS knows of, once: the examples, every item of the other starter catalogs, the packs at their addresses and the source archives, each described, tagged and placed", () => {
    const catalog = catalogOf(ADDRESSES);
    const addresses = addressesOf(catalog);
    const listed = new Set(addresses);
    const known = [
      ...EXAMPLES,
      ...OTHERS.flatMap((file) => addressesOf(catalogOf(file))),
      ...Object.values(
        JSON.parse(fileOf("packs/autonomi-addresses.json")) as Record<
          string,
          string
        >
      ),
      ...(
        JSON.parse(fileOf("packs/sources.json")) as { autonomi?: string }[]
      ).flatMap(({ autonomi }) => (autonomi ? [autonomi] : [])),
    ].filter(Boolean);

    expect([
      new Set(addresses).size === addresses.length,
      addresses.every((address) => ADDRESS.test(address)),
      known.every((address) => listed.has(address)),
      addresses.length > known.length,
    ]).toStrictEqual([true, true, true, true]);
    expect(
      catalog.items.every(
        ({ description, fields, tags }) =>
          (description?.length ?? 0) > 20 &&
          (tags?.length ?? 0) > 0 &&
          typeof fields.website === "string"
      )
    ).toBe(true);
  });

  it("name Lighthouse's seven pages as pages of the website, each a Markdown page", () => {
    const pages = catalogOf(ADDRESSES).items.filter(
      ({ fields }) => fields.website === "Lighthouse"
    );

    expect(pages.map(({ title }) => title)).toStrictEqual([
      "Lighthouse",
      "About Autonomi OS",
      "Pictures",
      "Sound, video and files",
      "Links and navigation",
      "Writing in Markdown",
      "Publish your own",
    ]);
    expect(
      pages.every(({ contentType }) => contentType === "text/markdown")
    ).toBe(true);
  });
});

describe("the index of the default catalogs", () => {
  it("lists the eight of DEFAULT_CATALOGS.md, by id, app, kind and title, in the list's order", () => {
    const listed = JSON.parse(
      readFileSync(join(FOLDER, "catalogs.json"), "utf8")
    ) as { catalogs: Pick<IndexEntry, "app" | "id" | "kind" | "title">[] };

    expect(
      index().catalogs.map(({ app, id, kind, title }) => [id, app, kind, title])
    ).toStrictEqual([
      ["open-flash", "ruffle", "flash", "Open Flash"],
      ["free-music", "automusic", "music", "Free music"],
      ["free-videos", "autotube", "videos", "Free videos"],
      ["open-source-programs", "BoxedWine", "programs", "Open-source programs"],
      ["homebrew-games", "Emulator", "games", "Homebrew games"],
      ["open-library", "PDF", "documents", "Open library"],
      ["open-systems", "V86", "systems", "Open systems"],
      ["known-addresses", "AutonomiBrowser", "addresses", "Known addresses"],
    ]);
    expect(
      listed.catalogs.map(({ app, id, kind, title }) => [id, app, kind, title])
    ).toStrictEqual(
      index().catalogs.map(({ app, id, kind, title }) => [id, app, kind, title])
    );
  });

  it("gives each file's path, size and SHA-256 as the files are", () => {
    expect(index().version).toBe(1);
    expect(
      index().catalogs.map(({ path, sha256, size }) => [path, size, sha256])
    ).toStrictEqual(
      index().catalogs.map(({ app, id }) => {
        const bytes = readFileSync(join(FOLDER, app, `${id}.json`));

        return [
          `${app}/${id}.json`,
          bytes.length,
          createHash("sha256").update(bytes).digest("hex"),
        ];
      })
    );
  });

  it("is what scripts/catalogsIndex.js writes, and lists every catalog file there is", () => {
    const warnings: string[] = [];

    expect(readFileSync(join(FOLDER, "index.json"), "utf8")).toBe(
      indexText(catalogsIndex(FOLDER, (warning) => warnings.push(warning)))
    );
    expect(
      warnings.filter(
        (warning) => !warning.includes("is not the version its lasting address")
      )
    ).toStrictEqual([]);
    expect(filesIn().sort()).toStrictEqual(
      [
        "catalogs.json",
        "index.json",
        ...index().catalogs.map(({ path }) => path),
      ].sort()
    );
  });

  it("lists a catalog's copy on the network only while its file is the bytes uploaded there, says one changed since, and is read so by the OS", () => {
    const warnings: string[] = [];
    const [first, second] = index().catalogs;
    const uploaded = "a".repeat(64);
    const stale = "b".repeat(64);
    const { catalogs } = catalogsIndex(
      FOLDER,
      (warning) => warnings.push(warning),
      {
        [first.id]: { address: uploaded, sha256: first.sha256 },
        [second.id]: { address: stale, sha256: "0".repeat(64) },
      }
    ) as { catalogs: IndexEntry[] };

    expect([catalogs[0].autonomi, catalogs[1].autonomi]).toStrictEqual([
      uploaded,
      undefined,
    ]);
    expect(warnings).toStrictEqual([
      `${second.path} is not the file uploaded at ${stale}: listed without its address (no Share) until it is uploaded again`,
    ]);
    expect(
      parseDefaultCatalogsIndex({
        catalogs: [
          { ...first, autonomi: uploaded },
          { ...second, autonomi: "not an address" },
        ],
        version: 1,
      }).map(({ autonomi }) => autonomi)
    ).toStrictEqual([uploaded, undefined]);
  });

  it("lists a catalog with a lasting address by that address, whatever version it ships, and says when its file is not the version the pointer leads to", () => {
    const warnings: string[] = [];
    const [first, second] = index().catalogs;
    const pointer = "c".repeat(64);
    const otherPointer = "d".repeat(64);
    const { catalogs } = catalogsIndex(
      FOLDER,
      (warning) => warnings.push(warning),
      {
        [first.id]: { address: "a".repeat(64), pointer, sha256: first.sha256 },
        [second.id]: {
          address: "b".repeat(64),
          pointer: otherPointer,
          sha256: "0".repeat(64),
        },
      }
    ) as { catalogs: IndexEntry[] };

    expect([catalogs[0].autonomi, catalogs[1].autonomi]).toStrictEqual([
      pointer,
      otherPointer,
    ]);
    expect(warnings).toStrictEqual([
      `${second.path} is not the version its lasting address ${otherPointer} leads to: upload it again and move the pointer`,
    ]);
  });

  it("is read whole by the OS, each catalog's title its own", () => {
    expect(parseDefaultCatalogsIndex(index())).toStrictEqual(index().catalogs);
    expect(
      index().catalogs.map(
        ({ path }) =>
          (
            JSON.parse(readFileSync(join(FOLDER, path), "utf8")) as {
              title: string;
            }
          ).title
      )
    ).toStrictEqual(index().catalogs.map(({ title }) => title));
  });
});
