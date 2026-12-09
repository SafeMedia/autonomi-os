import {
  isTouchDevice,
  LARGE_UPLOAD_ON_PHONE_BYTES,
  warnsOfLargeUpload,
} from "utils/apps/largeUploads";


const TOUCH_QUERY = "(hover: none) and (pointer: coarse)";

const pretend = (phone: "no matchMedia" | boolean): void => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value:
      phone === "no matchMedia"
        ? undefined
        : (query: string) => ({ matches: phone && query === TOUCH_QUERY }),
    writable: true,
  });
};

describe("asking before a large upload on a phone or tablet", () => {
  afterEach(() => pretend(false));

  it("knows a phone or tablet by its main pointer: no hover, a coarse one", () => {
    pretend(true);
    expect(isTouchDevice()).toBe(true);

    pretend(false);
    expect(isTouchDevice()).toBe(false);

    pretend("no matchMedia");
    expect(isTouchDevice()).toBe(false);
  });

  it("asks over 100 MB on a phone, and never on a computer", () => {
    pretend(true);

    expect(LARGE_UPLOAD_ON_PHONE_BYTES).toBe(104_857_600);
    expect(warnsOfLargeUpload(LARGE_UPLOAD_ON_PHONE_BYTES)).toBe(false);
    expect(warnsOfLargeUpload(LARGE_UPLOAD_ON_PHONE_BYTES + 1)).toBe(true);

    pretend(false);

    expect(warnsOfLargeUpload(10 * LARGE_UPLOAD_ON_PHONE_BYTES)).toBe(false);
  });
});
