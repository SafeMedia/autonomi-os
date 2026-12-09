import {
  type BuiltInKind,
  type Catalog,
  defaultRest,
  type ItemSource,
  KINDS,
} from "components/apps/CatalogCrafter/kinds";


const SAMPLE_VIDEO: ItemSource = {
  address: "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c",
};
const SAMPLE_SONG: ItemSource = {
  address: "2e36c503096c296a9bb17258fc29dda5d9f5ba9706964000ec0760f9adbc7082",
};
const SAMPLE_PAGE: ItemSource = {
  address: "a498aa8b3c89e98a80edd85a4609fbf870a12dabca68225e8908f0d1c16d22f8",
};
const ADDED_AT = "2026-11-11T12:00:00Z";

export const SAMPLES: Readonly<Record<BuiltInKind, Catalog>> = Object.freeze({
  addresses: {
    info: KINDS.addresses,
    items: [
      {
        addedAt: ADDED_AT,
        contentType: "text/markdown",
        description:
          "An example website of seven pages that shows what a page can do. Replace the source with the address of a page you uploaded, and say what it is: AutoSearch, the Autonomi Browser's home page, finds an address by its title, description, tags, website and author.",
        extra: {},
        fields: { website: "Lighthouse" },
        id: "w-samplelightho",
        size: 24_161,
        source: SAMPLE_PAGE,
        tags: ["sample", "website"],
        title: "Lighthouse",
      },
    ],
    kind: "addresses",
    rest: defaultRest("addresses"),
    title: "My addresses",
  },
  apps: {
    info: KINDS.apps,
    items: [],
    kind: "apps",
    rest: defaultRest("apps"),
    title: "My apps",
  },
  documents: {
    info: KINDS.documents,
    items: [
      {
        addedAt: ADDED_AT,
        description:
          "Replace the source with the Autonomi address of a PDF you uploaded, or the path of one in the OS.",
        extra: {},
        fields: { licence: "CC BY 4.0", year: 2024 },
        id: "d-sampledocumnt",
        source: { path: "/Users/Public/Documents/PDFs/document.pdf" },
        tags: ["sample"],
        title: "Your first document",
      },
    ],
    kind: "documents",
    rest: defaultRest("documents"),
    title: "My documents",
  },
  files: {
    info: KINDS.files,
    items: [
      {
        addedAt: ADDED_AT,
        contentType: "video/mp4",
        description:
          "A file on the Autonomi network, by its address. Any kind of file goes in a files catalog.",
        extra: {},
        fields: {},
        id: "f-samplelego0000",
        size: 54_903_201,
        source: SAMPLE_VIDEO,
        tags: ["sample"],
        title: "LEGO (a sample file from try.autonomi.com)",
      },
    ],
    kind: "files",
    rest: defaultRest("files"),
    title: "My files",
  },
  flash: {
    info: KINDS.flash,
    items: [
      {
        addedAt: ADDED_AT,
        description:
          "Replace the source with the Autonomi address of a SWF you uploaded, or the path of one in your Flash folder. The Flash Player reads the Flash catalogs kept in its folder: save this one there.",
        extra: {},
        fields: { year: 2005 },
        id: "m-samplemovie00",
        source: { path: "/Users/Public/Documents/Flash/movie.swf" },
        tags: ["sample"],
        title: "Your first movie",
      },
    ],
    kind: "flash",
    rest: defaultRest("flash"),
    title: "My Flash",
  },
  games: {
    info: KINDS.games,
    items: [
      {
        addedAt: ADDED_AT,
        description:
          "Replace the source with the Autonomi address of a ROM you uploaded, or the path of one in the OS, and pick its system.",
        extra: {},
        fields: { system: "nes", year: 1990 },
        id: "g-samplegame0000",
        source: { path: "/Users/Public/Downloads/game.nes" },
        tags: ["sample"],
        title: "Your first game",
      },
    ],
    kind: "games",
    rest: defaultRest("games"),
    title: "My games",
  },
  music: {
    info: KINDS.music,
    items: [
      {
        addedAt: ADDED_AT,
        contentType: "audio/mpeg",
        extra: {},
        fields: {
          album: "try.autonomi.com samples",
          artist: "Autonomi samples",
          genre: "sample",
        },
        id: "t-sample3tones00",
        size: 321_035,
        source: SAMPLE_SONG,
        title: "Three tones",
      },
    ],
    kind: "music",
    rest: defaultRest("music"),
    title: "My music",
  },
  programs: {
    info: KINDS.programs,
    items: [
      {
        addedAt: ADDED_AT,
        description:
          "Replace the source with the Autonomi address of a program you uploaded (a zip of its folder, or one .exe), or the path of one in the OS.",
        extra: {},
        fields: { platform: "win32", year: 1998 },
        id: "p-sampleprogram0",
        source: { path: "/Users/Public/Downloads/program.zip" },
        tags: ["sample"],
        title: "Your first program",
      },
    ],
    kind: "programs",
    rest: defaultRest("programs"),
    title: "My programs",
  },
  systems: {
    info: KINDS.systems,
    items: [
      {
        addedAt: ADDED_AT,
        description:
          "Replace the source with the Autonomi address of a disk image you uploaded (a CD's .iso, a floppy's or a hard disk's .img, or a Linux kernel's .bin), or the path of one in the OS, and pick its format.",
        extra: {},
        fields: { format: "iso", year: 1995 },
        id: "s-samplesystem00",
        source: { path: "/Users/Public/Downloads/system.iso" },
        tags: ["sample"],
        title: "Your first system",
      },
    ],
    kind: "systems",
    rest: defaultRest("systems"),
    title: "My systems",
  },
  videos: {
    info: KINDS.videos,
    items: [
      {
        addedAt: ADDED_AT,
        contentType: "video/mp4",
        description:
          "“Data That Encrypts Itself (with LEGO)”, one of the files featured on try.autonomi.com.",
        extra: {},
        fields: { duration: 231.34 },
        id: "v-samplelego0000",
        size: 54_903_201,
        source: SAMPLE_VIDEO,
        tags: ["sample", "lego"],
        title: "LEGO (sample from try.autonomi.com)",
      },
    ],
    kind: "videos",
    rest: defaultRest("videos"),
    title: "My videos",
  },
});

export const sampleCatalog = (kind: BuiltInKind, title?: string): Catalog => {
  const sample = SAMPLES[kind];

  return {
    info: KINDS[kind],
    items: sample.items.map((item) => ({
      ...item,
      extra: { ...item.extra },
      fields: { ...item.fields },
      ...(item.tags && { tags: [...item.tags] }),
    })),
    kind,
    rest: defaultRest(kind),
    title: title?.trim() || sample.title,
  };
};
