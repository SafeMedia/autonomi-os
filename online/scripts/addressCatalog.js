const { readdirSync, readFileSync, writeFileSync } = require("fs");
const { join, relative } = require("path");

const ROOT = join(__dirname, "..");
const CATALOGS = join(ROOT, "public", "catalogs");
const OUT = join(CATALOGS, "AutonomiBrowser", "known-addresses.json");
const SEEDS = join(__dirname, "addressCatalogSeeds.json");
const TITLE = "Known addresses";
const ADDED_AT = "2026-11-28T12:00:00Z";
const ADDRESS = /^[\da-f]{64}$/;

const KINDS = {
  documents: {
    app: "PDF",
    itemsKey: "documents",
    tag: "document",
    what: "A PDF",
  },
  flash: {
    app: "Flash Player",
    itemsKey: "movies",
    tag: "flash",
    what: "A Flash movie or game",
  },
  games: { app: "Emulator", itemsKey: "games", tag: "game", what: "A game" },
  music: { app: "AutoMusic", itemsKey: "tracks", tag: "song", what: "A song" },
  programs: {
    app: "BoxedWine",
    itemsKey: "programs",
    tag: "program",
    what: "A Windows program",
  },
  systems: {
    app: "Virtual x86",
    itemsKey: "systems",
    tag: "system",
    what: "An operating system",
  },
  videos: {
    app: "AutoTube",
    itemsKey: "videos",
    tag: "video",
    what: "A video",
  },
};

const PACKS = {
  automusic:
    "Plays music stored on the Autonomi network, and the songs in a folder of this OS, from a catalog you keep.",
  autotube:
    "Plays videos stored on the Autonomi network from a catalog you keep, with playlists, thumbnails, imports and sharing.",
  classicube:
    "ClassiCube, a free block-building sandbox game built for the web.",
  "cube-racer": "A small racing game for Autonomi OS.",
  dbviewer:
    "Searches and browses database files (SQLite, CSV, TSV, JSON, JSON Lines, XLSX) from the OS or the Autonomi network.",
  "dx-ball": "DX-Ball, the brick-breaking game, built for the web.",
  "kiwi-irc":
    "Kiwi IRC, a chat client for IRC networks, in a window of the OS.",
  monaco:
    "The Monaco Editor, the code editor of Visual Studio Code, as an app of the OS.",
  paint:
    "JS Paint, a web remake of classic Paint, which also opens and saves drawings on the Autonomi network.",
  "penguin-glide": "A small arcade game for Autonomi OS.",
  pinball: "A small pinball game for Autonomi OS.",
  ruffle:
    "Plays Flash movies and games (SWF and SPL files) with Ruffle, from your folder, the Open Flash catalog and the Autonomi network.",
  sandspiel:
    "Sandspiel, a falling-sand game: sand, water, fire, plants and more, each grain reacting with the others.",
  snake: "The OS's own Snake, written in Rust and compiled to WebAssembly.",
  supertux:
    "SuperTux, the jump-and-run game with Tux the penguin, built for the web.",
  tic80:
    "TIC-80, a fantasy computer for making and playing tiny games, with its own code, sprite, map and sound editors.",
  tinymce: "TinyMCE, a rich-text editor, in a window of the OS.",
  vim: "Vim 7.4 built for the web (vim.js), the modal text editor.",
};

const read = (file) => JSON.parse(readFileSync(file, "utf8"));

const oneLine = (text) =>
  String(text || "")
    .replace(/\s+/g, " ")
    .trim();

const tagsOf = (...tags) =>
  [
    ...new Set(
      tags
        .flat()
        .filter((tag) => typeof tag === "string")
        .map((tag) => tag.trim().toLowerCase().slice(0, 32))
        .filter(Boolean)
    ),
  ].slice(0, 20);

const itemOf = ({
  address,
  author,
  contentType,
  description,
  size,
  tags,
  title,
  website,
}) => ({
  id: `w-${address.slice(0, 12)}`,
  title: oneLine(title).slice(0, 200),
  ...(description && {
    description: String(description).trim().slice(0, 5000),
  }),
  ...(tags.length > 0 && { tags }),
  source: { address },
  ...(contentType && { contentType }),
  ...(Number.isSafeInteger(size) && size >= 0 && { size }),
  ...(website && { website: oneLine(website).slice(0, 200) }),
  ...(author && { author: oneLine(author).slice(0, 200) }),
  addedAt: ADDED_AT,
});

const seedItems = () =>
  read(SEEDS).map((seed) =>
    itemOf({ ...seed, address: seed.source.address, tags: tagsOf(seed.tags) })
  );

const songDescription = ({ album, artist, genre, year }) =>
  [
    "A song",
    artist ? ` by ${artist}` : "",
    album ? `, from the album ${album}` : "",
    year ? ` (${year})` : "",
    genre ? `, ${String(genre).toLowerCase()}` : "",
    ".",
  ].join("");

const catalogItems = () => {
  const list = read(join(CATALOGS, "catalogs.json"));
  const items = [];

  for (const entry of list.catalogs) {
    const kind = KINDS[entry.kind];

    if (!kind) continue;

    const json = read(join(CATALOGS, entry.app, `${entry.id}.json`));

    for (const item of json[kind.itemsKey] || []) {
      const address = item.source && item.source.address;

      if (typeof address !== "string" || !ADDRESS.test(address)) continue;

      const described =
        oneLine(item.description) ||
        (entry.kind === "music" ? songDescription(item) : "");

      items.push(
        itemOf({
          address: address.toLowerCase(),
          author: item.author || item.artist || item.publisher,
          contentType: item.contentType,
          description: `${described ? `${described} ` : ""}${kind.what} of ${entry.title}, the catalog that comes with the OS: ${kind.app} shows it.`,
          size: item.size,
          tags: tagsOf(
            kind.tag,
            item.tags,
            item.system,
            item.platform,
            item.format,
            item.genre
          ),
          title: item.title,
          website: kind.app,
        })
      );
    }
  }

  return items;
};

const packItems = () => {
  const addresses = read(join(ROOT, "packs", "autonomi-addresses.json"));
  const index = read(join(ROOT, "public", "packs", "index.json"));
  const packs = Array.isArray(index)
    ? index
    : index.packs || Object.values(index);

  return packs
    .filter(({ id }) => ADDRESS.test(addresses[id] || ""))
    .map(({ id, name, publisher, size, version }) =>
      itemOf({
        address: addresses[id],
        author: publisher,
        contentType: "application/zip",
        description: `${PACKS[id] || `${name}, an app for Autonomi OS.`} An app of Autonomi OS, version ${version}, as a pack: the App Store installs it from this address.`,
        size,
        tags: tagsOf("app", "pack", id),
        title: name,
        website: "App Store",
      })
    );
};

const sourceItems = () =>
  read(join(ROOT, "packs", "sources.json"))
    .filter(({ autonomi }) => ADDRESS.test(autonomi || ""))
    .map(({ autonomi, description, fileName, licenses, name, size }) =>
      itemOf({
        address: autonomi,
        contentType: /\.zip$/i.test(fileName)
          ? "application/zip"
          : /\.xz$/i.test(fileName)
            ? "application/x-xz"
            : "application/x-tar",
        description: `${oneLine(description)} ${fileName}${licenses ? `, under ${licenses}` : ""}: the App Store's Source code downloads it.`,
        size,
        tags: tagsOf("source", "archive"),
        title: `${name}: source code`,
        website: "App Store",
      })
    );

const modelItems = () => {
  const folder = join(ROOT, "packs", "models");

  return readdirSync(folder)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .flatMap((name) => {
      const model = read(join(folder, name));
      const parts = (model.files || []).filter(({ address }) =>
        ADDRESS.test(address || "")
      );

      return parts.map(({ address, size }, index) =>
        itemOf({
          address,
          author: model.publisher,
          contentType: "application/zip",
          description: `${oneLine(model.description)} Part ${index + 1} of ${parts.length} of the files of ${model.name}, which the App Store's Models downloads and puts together.`,
          size,
          tags: tagsOf("model", "ant", model.id),
          title: `${model.name}, part ${index + 1} of ${parts.length}`,
          website: "App Store",
        })
      );
    });
};

const addressCatalog = () => {
  const seen = new Set();
  const addresses = [];

  for (const item of [
    ...seedItems(),
    ...catalogItems(),
    ...packItems(),
    ...sourceItems(),
    ...modelItems(),
  ]) {
    if (seen.has(item.source.address)) continue;
    seen.add(item.source.address);
    addresses.push(item);
  }

  return { version: 1, kind: "addresses", title: TITLE, addresses };
};

const catalogText = (catalog) =>
  `${JSON.stringify(catalog, undefined, 2)}\n`.replaceAll("\n", "\r\n");

module.exports = { addressCatalog, catalogText, OUT, TITLE };

if (require.main === module) {
  const catalog = addressCatalog();

  writeFileSync(OUT, catalogText(catalog));
  console.info(
    `Listed ${catalog.addresses.length} addresses in ${relative(process.cwd(), OUT)}`
  );
}
