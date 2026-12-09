import { AUTOMUSIC_PACK_ID, autoMusicProcess } from "utils/apps/autoMusicApp";
import { catalogKindOf, isCatalogText } from "utils/apps/autoTubeFiles";


describe("autoMusicProcess", () => {
  it("is the pack's process, installed or not", () => {
    expect([AUTOMUSIC_PACK_ID, autoMusicProcess()]).toStrictEqual([
      "automusic",
      "app-automusic",
    ]);
  });

  it("tells an AutoMusic catalog from an AutoTube one, and both from other JSON", () => {
    expect(
      [
        '{"version":1,"tracks":[]}',
        '{"version":1,"videos":[]}',
        '{"version":1,"videos":[],"tracks":[]}',
        '{"version":2,"tracks":[]}',
        '{"version":1,"tracks":{}}',
        "[1]",
      ].map((text) => catalogKindOf(text))
    ).toStrictEqual([
      "automusic",
      "autotube",
      "autotube",
      undefined,
      undefined,
      undefined,
    ]);
    expect(isCatalogText('﻿{"version":1,"tracks":[]}')).toBe(true);
  });
});
