import { installFakeOs, removeFakeOs } from "__tests__/apps/autotube/fakeOs";
import {
  type Catalog,
  parseCatalog,
  serializeCatalog,
  TOO_LARGE_TEXT,
} from "apps/autotube/catalog";
import { catalogFileName, sharedFileName } from "apps/autotube/functions";
import { loadedName, sharedCatalog, withShare } from "apps/autotube/share";


const A = "a".repeat(64);
const B = "b".repeat(64);
const PICTURE = "c".repeat(64);
const DATA_URL = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const EMBEDDED = "data:image/png;base64,iVBORw0KGgo=";

const read = (text: string): Catalog => {
  const parsed = parseCatalog(text);

  if ("problem" in parsed) throw new Error(parsed.problem);

  return parsed.catalog;
};

const MINE = read(
  JSON.stringify({
    mine: "kept in my file only",
    playlists: [
      {
        cover: { path: "/Users/Public/Pictures/cover.png" },
        id: "p-1",
        title: "Trip",
        videos: ["v-a", "v-local", "v-b"],
        whose: "mine",
      },
    ],
    shared: [{ address: B, at: "2026-10-01T10:00:00.000Z" }],
    title: "Lisbon trip",
    version: 1,
    videos: [
      {
        addedAt: "2026-10-20T10:00:00Z",
        author: "Me",
        contentType: "video/mp4",
        description: "Day one",
        duration: 12.5,
        id: "v-a",
        note: "a field AutoTube does not know",
        size: 1000,
        source: { address: A, via: "mine" },
        tags: ["lisbon"],
        thumbnail: DATA_URL,
        title: "Tram 28",
      },
      {
        id: "v-local",
        source: { path: "/Users/Public/Videos/beach.mp4" },
        thumbnail: { path: "/Users/Public/Pictures/beach.jpg" },
        title: "Beach",
      },
      {
        id: "v-b",
        source: { address: B },
        thumbnail: { address: PICTURE, kept: "mine" },
        title: "Castle",
      },
    ],
  })
);

const embed = (path: string): Promise<string | undefined> =>
  Promise.resolve(
    path === "/Users/Public/Pictures/cover.png" ? EMBEDDED : undefined
  );

describe("autoTube's shared catalog", () => {
  beforeEach(() => {
    installFakeOs();
  });

  afterEach(() => {
    removeFakeOs();
  });

  it("has the videos on Autonomi only, the files of the OS left out and named", async () => {
    const shared = await sharedCatalog(MINE, embed);

    if ("problem" in shared) throw new Error(shared.problem);

    expect(shared.catalog.videos.map(({ id }) => id)).toStrictEqual([
      "v-a",
      "v-b",
    ]);
    expect(shared.leftOut.map(({ title }) => title)).toStrictEqual(["Beach"]);
    expect(shared.text).not.toContain("/Users/Public");
  });

  it("keeps each video's own fields, its thumbnail as given or at its address; nothing AutoTube does not know", async () => {
    const shared = await sharedCatalog(MINE, embed);

    if ("problem" in shared) throw new Error(shared.problem);

    expect(JSON.parse(shared.text)).toStrictEqual({
      playlists: [
        { cover: EMBEDDED, id: "p-1", title: "Trip", videos: ["v-a", "v-b"] },
      ],
      title: "Lisbon trip",
      version: 1,
      videos: [
        {
          addedAt: "2026-10-20T10:00:00Z",
          author: "Me",
          contentType: "video/mp4",
          description: "Day one",
          duration: 12.5,
          id: "v-a",
          size: 1000,
          source: { address: A },
          tags: ["lisbon"],
          thumbnail: DATA_URL,
          title: "Tram 28",
        },
        {
          id: "v-b",
          source: { address: B },
          thumbnail: { address: PICTURE },
          title: "Castle",
        },
      ],
    });
  });

  it("leaves out a picture file of the OS that cannot be embedded", async () => {
    const shared = await sharedCatalog(
      read(
        JSON.stringify({
          version: 1,
          videos: [
            {
              source: { address: A },
              thumbnail: { path: "/Users/Public/Pictures/a.heic" },
              title: "A",
            },
          ],
        })
      ),
      embed
    );

    if ("problem" in shared) throw new Error(shared.problem);

    expect("thumbnail" in shared.catalog.videos[0]).toBe(false);
  });

  it("is refused when it would be larger than a catalog may be", async () => {
    const huge = read(
      JSON.stringify({
        version: 1,
        videos: [{ source: { address: A }, title: "A" }],
      })
    );
    const thumbnail = `data:image/jpeg;base64,${"A".repeat(200 * 1024)}`;
    const many = {
      ...huge,
      videos: Array.from({ length: 90 }, (_, index) => ({
        ...huge.videos[0],
        id: `v-${index}`,
        source: { address: index.toString(16).padStart(64, "0") },
        thumbnail,
      })),
    };

    await expect(sharedCatalog(many, embed)).resolves.toStrictEqual({
      problem: TOO_LARGE_TEXT,
    });
  });

  it("is named after the catalog's title, as a file may be named", () => {
    expect([
      sharedFileName("Lisbon trip"),
      sharedFileName("a/b: c?"),
      sharedFileName("..."),
      catalogFileName("..."),
    ]).toStrictEqual([
      "Lisbon trip.autotube.json",
      "a_b_ c_.autotube.json",
      "AutoTube.autotube.json",
      undefined,
    ]);
  });

  it("is saved, once loaded by its address, under a name of that address", () => {
    expect(loadedName(A)).toBe("AutoTube-aaaaaaaa.json");
  });
});

describe("a share kept in the catalog", () => {
  beforeEach(() => {
    installFakeOs();
  });

  afterEach(() => {
    removeFakeOs();
  });

  it("comes after the shares kept before, in the catalog's own fields, and reads back", () => {
    const share = { address: A, at: "2026-10-24T21:00:00.000Z" };
    const kept = read(serializeCatalog(withShare(MINE, share)));

    expect(kept.extra?.shared).toStrictEqual([
      { address: B, at: "2026-10-01T10:00:00.000Z" },
      share,
    ]);
    expect(kept.extra?.mine).toBe("kept in my file only");
  });

  it("starts the list when the catalog has none, or a field of that name that is no list", () => {
    const share = { address: A, at: "2026-10-24T21:00:00.000Z" };
    const none = read(JSON.stringify({ version: 1 }));
    const other = read(JSON.stringify({ shared: "yes", version: 1 }));

    expect([
      withShare(none, share).extra?.shared,
      withShare(other, share).extra?.shared,
    ]).toStrictEqual([[share], [share]]);
  });
});
