import { keepPending, pendingOf } from "apps/automusic/pendingUploads";


const KEY = "pendingUploads";

describe("the pending uploads of AutoMusic, as stored", () => {
  beforeEach(() => localStorage.clear());

  it("keeps a record stored with its catalogue, its folder and what it was for", () => {
    const at = Date.now();

    localStorage.setItem(
      KEY,
      JSON.stringify({
        "automusic-1": {
          at,
          catalogue: "Trip.json",
          folder: "/Users/Public/Documents",
          kind: "share",
        },
      })
    );

    expect(pendingOf("automusic-1")).toStrictEqual({
      at,
      catalogue: "Trip.json",
      folder: "/Users/Public/Documents",
      kind: "share",
    });
  });

  it("stores a record's catalogue under the field it was always stored under", () => {
    keepPending("automusic-2", {
      at: Date.now(),
      catalogue: "Trip.json",
      folder: "/Users/Public/Documents",
      kind: "share",
    });

    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<
      string,
      Record<string, unknown>
    >;

    expect(stored["automusic-2"]).toHaveProperty("catalogue", "Trip.json");
    expect(stored["automusic-2"]).not.toHaveProperty("catalog");
  });
});
