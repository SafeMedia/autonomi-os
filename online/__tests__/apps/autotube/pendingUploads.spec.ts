import { keepPending, pendingOf } from "apps/autotube/pendingUploads";


const KEY = "pendingUploads";

describe("the pending uploads of AutoTube, as stored", () => {
  beforeEach(() => localStorage.clear());

  it("keeps a record stored with its catalogue, its folder and what it was for", () => {
    const at = Date.now();

    localStorage.setItem(
      KEY,
      JSON.stringify({
        "autotube-1": {
          at,
          catalogue: "Trip.json",
          folder: "/Users/Public/Documents",
          kind: "share",
        },
      })
    );

    expect(pendingOf("autotube-1")).toStrictEqual({
      at,
      catalogue: "Trip.json",
      folder: "/Users/Public/Documents",
      kind: "share",
    });
  });

  it("stores a record's catalogue under the field it was always stored under", () => {
    keepPending("autotube-2", {
      at: Date.now(),
      catalogue: "Trip.json",
      folder: "/Users/Public/Documents",
      kind: "share",
    });

    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<
      string,
      Record<string, unknown>
    >;

    expect(stored["autotube-2"]).toHaveProperty("catalogue", "Trip.json");
    expect(stored["autotube-2"]).not.toHaveProperty("catalog");
  });
});
