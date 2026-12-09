import { generateKeyPairSync } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { parseCatalog as parseMusic } from "apps/automusic/catalog";
import { parseCatalog as parseVideos } from "apps/autotube/catalog";
import {
  CATALOG_FOLDERS,
  type CatalogListFileSystem,
  findCatalogs,
} from "components/apps/CatalogCrafter/catalogList";
import {
  draftOf,
  findKinds,
  infoOfDraft,
  keyOf,
  KINDS_FOLDER,
  newDraftField,
  newKindDraft,
  parseKindText,
  serializeKind,
  slugOf,
} from "components/apps/CatalogCrafter/customKinds";
import {
  type Catalog,
  catalogFileName,
  CATALOGS_FOLDER,
  DEFAULT_KIND_ICON,
  emptyCatalog,
  KIND_ORDER,
  type KindInfo,
  KINDS,
  kindSchemaOf,
  newItem,
  NO_ITEMS_TEXT,
  normalizeAddress,
  NOT_A_CATALOG_TEXT,
  NOT_JSON_TEXT,
  parseCatalogText,
  parseKindSchema,
  problemClause,
  serializeCatalog,
  TOO_LARGE_TEXT,
  TOO_MANY_TEXT,
  UNKNOWN_KIND_TEXT,
  withKindInfo,
  WRONG_VERSION_TEXT,
} from "components/apps/CatalogCrafter/kinds";
import { sampleCatalog, SAMPLES } from "components/apps/CatalogCrafter/samples";
import processDirectory from "contexts/process/directory";
import {
  APP_CATALOG_KIND,
  EMPTY_CATALOG_TEXT,
  parseAppCatalog,
} from "utils/apps/appCatalog";
import { INSTALLED_APP_PID_PREFIX } from "utils/apps/registryState";


// eslint-disable-next-line unicorn/prefer-module
const ROOT = join(__dirname, "../../..");
const ADDRESS =
  "41852ea4bc68193565974e39552ce3ac1b32edddc7e9695910eaff1fbc34645c";
const KEY = generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" })
  .x as string;

const shipped = (name: string): string =>
  readFileSync(join(ROOT, "public/catalogs", name), "utf8");

const parsed = (text: string): Catalog => {
  const result = parseCatalogText(text);

  if ("problem" in result) throw new Error(result.problem);

  return result.catalog;
};

describe("the catalog kinds", () => {
  it("are videos, music, games, apps, programs, operating systems, documents, Flash, addresses and files, each with its app, its items' key and its picture's", () => {
    expect(KIND_ORDER).toStrictEqual([
      "videos",
      "music",
      "games",
      "apps",
      "programs",
      "systems",
      "documents",
      "flash",
      "addresses",
      "files",
    ]);
    expect(
      KIND_ORDER.map((kind) => [
        KINDS[kind].itemsKey,
        KINDS[kind].imageKey,
        KINDS[kind].app?.pid,
      ])
    ).toStrictEqual([
      ["videos", "thumbnail", "app-autotube"],
      ["tracks", "cover", "app-automusic"],
      ["games", "cover", "Emulator"],
      ["apps", "icon", "AppStore"],
      ["programs", "icon", "BoxedWine"],
      ["systems", "cover", "V86"],
      ["documents", "cover", "PDF"],
      ["movies", "cover", "app-ruffle"],
      ["addresses", "image", "AutonomiBrowser"],
      ["files", "image", undefined],
    ]);
  });

  it("each name an app the OS has, by its process id and as it is called: one of its own (the process directory), or a pack it ships", () => {
    const packs = JSON.parse(
      readFileSync(join(ROOT, "public/packs/index.json"), "utf8")
    ) as { id: string; name: string }[];
    const nameOf = (pid: string): string | undefined =>
      pid.startsWith(INSTALLED_APP_PID_PREFIX)
        ? packs.find(({ id }) => `${INSTALLED_APP_PID_PREFIX}${id}` === pid)
            ?.name
        : Object.hasOwn(processDirectory, pid)
          ? processDirectory[pid].title
          : undefined;
    const apps = KIND_ORDER.flatMap((kind) => {
      const { app } = KINDS[kind];

      return app ? [app] : [];
    });

    expect(apps).toHaveLength(9);
    expect(apps.map(({ name, pid }) => [pid, name])).toStrictEqual(
      apps.map(({ pid }) => [pid, nameOf(pid)])
    );
  });

  it("say a check's problem after a colon as a clause: the file or the catalog is it, the first letter small, and not a catalog only once", () => {
    expect(
      [
        NOT_JSON_TEXT,
        NOT_A_CATALOG_TEXT,
        WRONG_VERSION_TEXT,
        TOO_MANY_TEXT,
        NO_ITEMS_TEXT(KINDS.games),
        "The game 2 has no title.",
        EMPTY_CATALOG_TEXT,
      ].map(
        (problem) => `That file is not a catalog: ${problemClause(problem)}`
      )
    ).toStrictEqual([
      "That file is not a catalog: it is not a JSON file.",
      "That file is not a catalog: it has no videos, tracks, games, apps, programs, systems, documents, movies, addresses or files, and names no kind of its own.",
      "That file is not a catalog: it is not of version 1.",
      "That file is not a catalog: it has more than 20,000 items.",
      'That file is not a catalog: it has no "games" list of its games.',
      "That file is not a catalog: the game 2 has no title.",
      "That file is not a catalog: it lists no apps.",
    ]);
  });

  it("reads the OS's own AutoTube and AutoMusic catalogs as videos and music, every field kept", () => {
    const videos = parsed(shipped("autotube/free-videos.json"));
    const music = parsed(shipped("automusic/free-music.json"));

    expect([
      videos.kind,
      videos.items.length > 10,
      "playlists" in videos.rest,
    ]).toStrictEqual(["videos", true, true]);
    expect(videos.items[0].fields.duration).toStrictEqual(expect.any(Number));
    expect([
      music.kind,
      music.items[0].fields.artist,
      music.items[0].fields.album,
    ]).toStrictEqual([
      "music",
      "Johann Sebastian Bach",
      "The Open Goldberg Variations",
    ]);
    expect(Object.keys(music.rest).sort()).toStrictEqual([
      "albums",
      "liked",
      "playlists",
    ]);
  });

  it("writes a videos catalog AutoTube reads, and a music catalog AutoMusic reads, with what it was read with", () => {
    const videosText = serializeCatalog(
      parsed(shipped("autotube/free-videos.json"))
    );
    const musicText = serializeCatalog(
      parsed(shipped("automusic/free-music.json"))
    );
    const videos = parseVideos(videosText);
    const music = parseMusic(musicText);

    expect("catalog" in videos ? videos.catalog.videos.length : 0).toBe(
      parsed(shipped("autotube/free-videos.json")).items.length
    );
    expect("catalog" in music && music.catalog.tracks[0].artist).toBe(
      "Johann Sebastian Bach"
    );
    expect(JSON.parse(videosText)).toStrictEqual(
      JSON.parse(shipped("autotube/free-videos.json"))
    );
  });

  it("writes every sample so that its kind reads it back the same, the video and music ones by their apps too", () => {
    const texts = Object.fromEntries(
      KIND_ORDER.map((kind) => [kind, serializeCatalog(sampleCatalog(kind))])
    );

    expect(KIND_ORDER.map((kind) => parsed(texts[kind]))).toStrictEqual(
      KIND_ORDER.map((kind) => sampleCatalog(kind))
    );
    expect([
      "catalog" in parseVideos(texts.videos),
      "catalog" in parseMusic(texts.music),
    ]).toStrictEqual([true, true]);
  });

  it("writes an apps catalog that reads back the same, and that the App Store's reader lists every app of, its permissions kept", () => {
    const icon = "data:image/png;base64,iVBORw0KGgo=";
    const permissions = [{ key: "storage", reason: "Keeps your notes." }];
    const catalog: Catalog = {
      ...emptyCatalog(KINDS.apps, "Jane's apps"),
      items: [
        {
          addedAt: "2026-11-13T12:00:00.000Z",
          description: "Notes that stay on your computer.",
          extra: { permissions },
          fields: {
            appId: "cool-app",
            publicKey: KEY,
            publisher: "Jane",
            sha256: "ab".repeat(32),
            version: "1.2.0",
          },
          id: "a-abcdefghijkl",
          image: icon,
          size: 123_456,
          source: { address: ADDRESS },
          tags: ["notes"],
          title: "Cool App",
        },
        {
          ...newItem(KINDS.apps, "Other App", { address: "cd".repeat(32) }),
          fields: { appId: "other-app", version: "0.1.0" },
        },
      ],
    };
    const text = serializeCatalog(catalog);

    expect(serializeCatalog(parsed(text))).toBe(text);
    expect(parsed(text)).toStrictEqual(catalog);
    expect(JSON.parse(text)).toMatchObject({
      apps: [{ icon, permissions, source: { address: ADDRESS } }, {}],
      kind: APP_CATALOG_KIND,
      version: 1,
    });
    expect(parseAppCatalog(text)).toMatchObject({
      apps: [
        {
          address: ADDRESS,
          description: "Notes that stay on your computer.",
          icon,
          id: "cool-app",
          manifest: { permissions },
          name: "Cool App",
          publicKey: KEY,
          publisher: "Jane",
          sha256: "ab".repeat(32),
          size: 123_456,
          version: "1.2.0",
        },
        { address: "cd".repeat(32), id: "other-app", name: "Other App" },
      ],
      skipped: 0,
      title: "Jane's apps",
    });
  });

  it("starts an apps catalog with no app, as no sample pack has an address", () => {
    expect(sampleCatalog("apps")).toStrictEqual({
      info: KINDS.apps,
      items: [],
      kind: "apps",
      rest: {},
      title: "My apps",
    });
    expect(JSON.parse(serializeCatalog(SAMPLES.apps))).toStrictEqual({
      apps: [],
      kind: APP_CATALOG_KIND,
      title: "My apps",
      version: 1,
    });
  });

  it("gives a new catalog a title of its own, and the sample's item its fields", () => {
    const games = sampleCatalog("games", "  Arcade night ");

    expect([
      games.title,
      games.items[0].fields.system,
      SAMPLES.games.title,
    ]).toStrictEqual(["Arcade night", "nes", "My games"]);
    expect(catalogFileName(games)).toBe("Arcade night.json");
    expect(catalogFileName(emptyCatalog(KINDS.files, 'a/b: "c"?'))).toBe(
      "a b c.json"
    );
    expect(catalogFileName(emptyCatalog(KINDS.music))).toBe(
      "Music catalog.json"
    );
  });

  it("refuses what is no catalog, by its first problem", () => {
    expect([
      parseCatalogText("nope"),
      parseCatalogText('{"version":1,"title":"x"}'),
      parseCatalogText('{"version":2,"videos":[]}'),
      parseCatalogText('{"version":1,"videos":[{"title":"a"}]}'),
      parseCatalogText(
        '{"version":1,"games":[{"title":"a","source":{"address":"zz"}}]}'
      ),
    ]).toStrictEqual([
      { problem: NOT_JSON_TEXT },
      { problem: NOT_A_CATALOG_TEXT },
      { problem: WRONG_VERSION_TEXT },
      {
        problem:
          "The video 1 has no source: an Autonomi address, or a path of the OS.",
      },
      {
        problem:
          "The game 1 has no source: an Autonomi address, or a path of the OS.",
      },
    ]);
  });

  it("gives an item read without an id one from its source, and a new item a fresh one of its kind", () => {
    const text = `{"version":1,"kind":"files","title":"t","files":[{"title":"a","source":{"address":"${ADDRESS.toUpperCase()}"},"extraField":5}]}`;
    const once = parsed(text);
    const twice = parsed(text);
    const fresh = newItem(KINDS.games, "New", { path: "/Users/Public/x.nes" });

    expect(once.items[0].id).toBe(twice.items[0].id);
    expect(once.items[0].id).toMatch(/^f-[a-z2-7]{12}$/);
    expect(once.items[0].source).toStrictEqual({ address: ADDRESS });
    expect(once.items[0].extra).toStrictEqual({ extraField: 5 });
    expect([
      fresh.id.startsWith("g-"),
      fresh.addedAt !== undefined,
    ]).toStrictEqual([true, true]);
  });

  it("takes an address with 0x in front, in either case, and nothing else", () => {
    expect(normalizeAddress(` 0x${ADDRESS.toUpperCase()} `)).toBe(ADDRESS);
    expect(normalizeAddress("abc")).toBeUndefined();
  });

  it("writes an address typed with 0x, or in capitals, as AutoTube reads it", () => {
    const text = serializeCatalog({
      ...emptyCatalog(KINDS.videos),
      items: [
        newItem(KINDS.videos, "A", { address: `0x${ADDRESS.toUpperCase()}` }),
      ],
    });
    const read = parseVideos(text);

    expect("catalog" in read && read.catalog.videos[0].source).toStrictEqual({
      address: ADDRESS,
    });
  });

  it("counts a catalog's size in bytes of UTF-8, not in characters", () => {
    expect(parseCatalogText(`"${"あ".repeat(6_000_000)}"`)).toStrictEqual({
      problem: TOO_LARGE_TEXT,
    });
  });
});

describe("the catalogs found", () => {
  const files = new Map<string, string>([
    [`${CATALOGS_FOLDER}/Mine.json`, serializeCatalog(sampleCatalog("games"))],
    [
      "/Users/Public/Videos/AutoTube.json",
      shipped("autotube/free-videos.json"),
    ],
    ["/Users/Public/Videos/notes.json", '{"not": "a catalog"}'],
    ["/Users/Public/Documents/readme.txt", "text"],
  ]);
  const fs: CatalogListFileSystem = {
    readdir: (folder) =>
      Promise.resolve(
        [...files.keys()]
          .filter(
            (path) =>
              path.startsWith(`${folder}/`) &&
              !path.slice(folder.length + 1).includes("/")
          )
          .map((path) => path.slice(folder.length + 1))
      ),
    readFile: (path) => {
      const text = files.get(path);

      return text === undefined
        ? Promise.reject(new Error("ENOENT"))
        : Promise.resolve(Buffer.from(text));
    },
    stat: (path) =>
      Promise.resolve({ mtimeMs: 1000, size: files.get(path)?.length ?? 0 }),
  };

  it("looks in the crafter's folder first, then the user's folders", () => {
    expect(CATALOG_FOLDERS[0]).toBe(CATALOGS_FOLDER);
    expect(CATALOG_FOLDERS).toContain("/Users/Public/Videos");
  });

  it("lists every .json file that is a catalog, with its kind, title, count and place, and nothing else", async () => {
    const found = await findCatalogs(fs);

    expect(
      found.map(({ folder, kind, name, title }) => [kind, name, folder, title])
    ).toStrictEqual([
      ["games", "Mine.json", CATALOGS_FOLDER, "My games"],
      [
        "videos",
        "AutoTube.json",
        "/Users/Public/Videos",
        expect.any(String) as string,
      ],
    ]);
    expect(found[0].items).toBe(1);
    expect(found[1].items).toBeGreaterThan(10);
  });
});

describe("the user's own kinds", () => {
  const RECIPES: KindInfo = {
    custom: true,
    fields: [
      { key: "servings", label: "Servings", placeholder: "4", type: "number" },
      {
        key: "course",
        label: "Course",
        options: ["starter", "main", "dessert"],
        type: "text",
      },
    ],
    folder: "/Users/Public/Documents",
    icon: DEFAULT_KIND_ICON,
    imageKey: "photo",
    itemName: "recipe",
    itemNamePlural: "recipes",
    itemsKey: "recipes",
    kind: "recipes",
    name: "Recipes",
    prefix: "r",
  };

  it("come from a draft: the id from the name, the plural and the items' field from the item's name, a field's key from its label", () => {
    const info = infoOfDraft({
      ...newKindDraft(),
      fields: [{ ...newDraftField(), label: "Page count", type: "number" }],
      itemName: "book",
      name: "My Books!",
    });

    expect(info).toMatchObject({
      fields: [{ key: "pageCount", label: "Page count", type: "number" }],
      imageKey: "image",
      itemNamePlural: "books",
      itemsKey: "books",
      kind: "my-books",
      prefix: "m",
    });
    expect([slugOf("  Récipes & Co "), keyOf("Track number")]).toStrictEqual([
      "recipes-co",
      "trackNumber",
    ]);
  });

  it("refuse what no file could carry: no name, a built-in kind's items' field, a field named as every item's are, two fields of one key, a built-in id", () => {
    const schema = kindSchemaOf(RECIPES);

    expect(infoOfDraft(newKindDraft())).toBe("The kind needs a name.");
    expect(
      typeof parseKindSchema("recipes", { ...schema, itemsKey: "videos" })
    ).toBe("string");
    expect(
      parseKindSchema("recipes", {
        ...schema,
        fields: [{ key: "title", label: "T", type: "text" }],
      })
    ).toMatch(/needs a key/);
    expect(
      parseKindSchema("recipes", {
        ...schema,
        fields: [
          { key: "a", label: "A", type: "text" },
          { key: "a", label: "B", type: "text" },
        ],
      })
    ).toBe("The kind has two fields with the key a.");
    expect(typeof parseKindSchema("videos", schema)).toBe("string");
  });

  it("may not take the apps' items field or their kind's id, which are the App Store's catalogs'", () => {
    const schema = kindSchemaOf(RECIPES);
    const refusal = parseKindSchema("recipes", { ...schema, itemsKey: "apps" });

    expect(refusal).toMatch(/^The kind's items' field .* is not .*\bapps\b/);
    expect(
      infoOfDraft({ ...newKindDraft(), itemName: "app", name: "Mine" })
    ).toBe(refusal);
    expect(parseKindSchema("apps", schema)).toMatch(/not one of the built-in/);
  });

  it("are kept as files that read back the same, found in the Kinds folder by name, what is no kind left out", async () => {
    const text = serializeKind(RECIPES);
    const fs = {
      readdir: (folder: string) =>
        folder === KINDS_FOLDER
          ? Promise.resolve(["recipes.json", "notes.json", "readme.txt"])
          : Promise.reject(new Error("ENOENT")),
      readFile: (path: string) =>
        Promise.resolve(
          Buffer.from(path.endsWith("recipes.json") ? text : "{}")
        ),
    };

    expect(parseKindText(text)).toStrictEqual({ info: RECIPES });
    await expect(findKinds(fs)).resolves.toStrictEqual([RECIPES]);
  });

  it("are found only in files named for their id, where Save kind and Delete kind find them", async () => {
    const fs = {
      readdir: () => Promise.resolve(["my-recipes-kind.json"]),
      readFile: () => Promise.resolve(Buffer.from(serializeKind(RECIPES))),
    };

    await expect(findKinds(fs)).resolves.toStrictEqual([]);
  });

  it("keep a number field's unit through the kind editor's draft", () => {
    const timed: KindInfo = {
      ...RECIPES,
      fields: [
        { key: "length", label: "Length", type: "number", unit: "seconds" },
      ],
    };

    expect(infoOfDraft(draftOf(timed))).toStrictEqual(timed);
  });

  it("refuse an icon that would load from another host, and take one of the OS", () => {
    const schema = kindSchemaOf(RECIPES);

    expect([
      typeof parseKindSchema("recipes", {
        ...schema,
        icon: "//tracker.example/p.png",
      }),
      typeof parseKindSchema("recipes", {
        ...schema,
        icon: "/\\tracker.example/p.png",
      }),
      typeof parseKindSchema("recipes", {
        ...schema,
        icon: "/System/Icons/pdf.webp",
      }),
    ]).toStrictEqual(["string", "string", "object"]);
  });

  it("read a catalog by the schema it carries when the kept kind's items' field was renamed since", () => {
    const text = serializeCatalog({
      ...emptyCatalog(RECIPES, "Dinner"),
      items: [newItem(RECIPES, "Soup", { address: ADDRESS })],
    });
    const renamed: KindInfo = { ...RECIPES, itemsKey: "dishes" };
    const read = parseCatalogText(text, [renamed]);

    expect(
      "catalog" in read && [
        read.catalog.info.itemsKey,
        read.catalog.items.length,
      ]
    ).toStrictEqual(["recipes", 1]);
  });

  it("move an item's values between its fields and the rest when its kind's fields change, an edited field written as edited", () => {
    const rated: KindInfo = {
      ...RECIPES,
      fields: [{ key: "rating", label: "Rating", type: "number" }],
    };
    const catalog: Catalog = {
      ...emptyCatalog(RECIPES, "Dinner"),
      items: [
        {
          ...newItem(RECIPES, "Soup", { address: ADDRESS }),
          extra: { rating: 3 },
          fields: { servings: 4 },
        },
      ],
    };
    const [item] = withKindInfo(catalog, rated).items;
    const written = JSON.parse(
      serializeCatalog({
        ...emptyCatalog(rated, "Dinner"),
        items: [
          {
            ...item,
            extra: { ...item.extra, rating: 3 },
            fields: { rating: 5 },
          },
        ],
      })
    ) as { recipes: Record<string, unknown>[] };

    expect([item.fields, item.extra]).toStrictEqual([
      { rating: 3 },
      { servings: 4 },
    ]);
    expect(written.recipes[0]).toMatchObject({ rating: 5, servings: 4 });
  });

  it("write a catalog of such a kind with the kind's definition, which reads back without the kind kept; without the definition, only the kind kept reads it", () => {
    const catalog: Catalog = {
      ...emptyCatalog(RECIPES, "Dinner"),
      items: [
        {
          ...newItem(RECIPES, "Soup", {
            path: "/Users/Public/Documents/soup.md",
          }),
          fields: { course: "starter", servings: 4 },
        },
      ],
    };
    const text = serializeCatalog(catalog);
    const json = JSON.parse(text) as Record<string, unknown>;
    const bare = JSON.stringify({
      kind: "recipes",
      recipes: json.recipes,
      title: "Dinner",
      version: 1,
    });
    const kept = parseCatalogText(bare, [RECIPES]);

    expect([
      json.kind,
      (json.schema as Record<string, unknown>).itemsKey,
      (json.recipes as Record<string, unknown>[])[0].course,
    ]).toStrictEqual(["recipes", "recipes", "starter"]);
    expect(parsed(text)).toStrictEqual(catalog);
    expect(parseCatalogText(bare)).toStrictEqual({
      problem: UNKNOWN_KIND_TEXT("recipes"),
    });
    expect("catalog" in kept ? kept.catalog.info : undefined).toBe(RECIPES);
  });
});
