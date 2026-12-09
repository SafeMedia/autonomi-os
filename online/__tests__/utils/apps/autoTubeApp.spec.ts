import { AUTOTUBE_PACK_ID, autoTubeProcess } from "utils/apps/autoTubeApp";


describe("autoTubeProcess", () => {
  it("is the pack's process, installed or not: the OS has no AutoTube of its own", () => {
    expect([AUTOTUBE_PACK_ID, autoTubeProcess()]).toStrictEqual([
      "autotube",
      "app-autotube",
    ]);
  });
});
