import {
  PAGE_GAP_PX,
  pagesBetween,
  pageShown,
  scrollAfterZoom,
  slotTops,
} from "components/apps/PDF/layout";
import { fitScale, scales, sharpness } from "components/apps/PDF/usePDF";


const LETTER = { height: 792, width: 612 };
const SLOT = PAGE_GAP_PX + LETTER.height;

describe("the PDF viewer's layout", () => {
  it("puts each page under the last, a gap above each, at the zoom in whole pixels", () => {
    expect(slotTops([LETTER, LETTER], 1)).toStrictEqual([0, SLOT, SLOT * 2]);
    expect(slotTops([LETTER], 0.67)).toStrictEqual([0, PAGE_GAP_PX + 531]);
  });

  it("finds the pages with a part between two heights, and none of no pages", () => {
    const tops = slotTops(
      Array.from({ length: 10 }, () => LETTER),
      1
    );

    expect(pagesBetween(tops, 0, 1000)).toStrictEqual([1, 2]);
    expect(pagesBetween(tops, -1000, 100)).toStrictEqual([1, 1]);
    expect(pagesBetween(tops, SLOT * 9.5, SLOT * 20)).toStrictEqual([10, 10]);
    expect(pagesBetween([0], 0, 1000)).toStrictEqual([0, 0]);
  });

  it("names the page most of the view shows", () => {
    const tops = slotTops(
      Array.from({ length: 10 }, () => LETTER),
      1
    );

    expect(pageShown(tops, 0, 500)).toBe(1);
    expect(pageShown(tops, SLOT + 100, 1000)).toBe(2);
    expect(pageShown(tops, SLOT + 500, 1000)).toBe(3);
  });

  it("scrolls after a zoom to the same spot of the same page in the middle of the view", () => {
    const sizes = Array.from({ length: 10 }, () => LETTER);
    const top = SLOT * 3 + PAGE_GAP_PX + 300 - 300;
    const after = scrollAfterZoom(sizes, 1, 2, top, 600);
    const pageTop = slotTops(sizes, 2)[3] + PAGE_GAP_PX;

    expect(after + 300 - pageTop).toBe(600);
    expect(scrollAfterZoom(sizes, 2, 1, after, 600)).toBe(top);
    expect(scrollAfterZoom([], 1, 2, 50, 600)).toBe(50);
  });

  it("starts a file at the zoom step that fits its page in the window", () => {
    expect(fitScale(800, 612)).toBe(1);
    expect(fitScale(500, 612)).toBe(0.8);
    expect(fitScale(0, 612)).toBe(1);
    expect(fitScale(800, 0)).toBe(1);
    expect(fitScale(400, 3000)).toBe(scales[0]);
  });

  it("draws a page as sharp as the screen, within 4096 by 4096 pixels", () => {
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: 2,
    });

    expect(sharpness(612, 792)).toBe(2);
    expect(sharpness(4096, 4096)).toBe(1);
    expect(sharpness(8192, 8192)).toBe(0.5);

    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: 1,
    });

    expect(sharpness(612, 792)).toBe(1);
  });
});
