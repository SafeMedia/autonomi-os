
export type PageSize = { height: number; width: number };

export const PAGE_GAP_PX = 4;

export const shownSize = (
  { height, width }: PageSize,
  scale: number
): PageSize => ({
  height: Math.round(height * scale),
  width: Math.round(width * scale),
});

export const slotTops = (sizes: PageSize[], scale: number): number[] => {
  const tops = [0];

  for (const size of sizes) {
    tops.push((tops.at(-1) ?? 0) + PAGE_GAP_PX + shownSize(size, scale).height);
  }

  return tops;
};

const slotAt = (tops: number[], y: number): number => {
  let low = 0;
  let high = Math.max(0, tops.length - 2);

  while (low < high) {
    const middle = Math.ceil((low + high) / 2);

    if (tops[middle] <= y) low = middle;
    else high = middle - 1;
  }

  return low;
};

export const pagesBetween = (
  tops: number[],
  from: number,
  to: number
): [number, number] =>
  tops.length < 2 ? [0, 0] : [slotAt(tops, from) + 1, slotAt(tops, to) + 1];

export const pageShown = (
  tops: number[],
  top: number,
  height: number
): number => {
  const [first, last] = pagesBetween(tops, top, top + height);
  let shown = first;
  let most = -Infinity;

  for (let page = first; page > 0 && page <= last; page += 1) {
    const seen =
      Math.min(tops[page], top + height) -
      Math.max(tops[page - 1] + PAGE_GAP_PX, top);

    if (seen > most) {
      most = seen;
      shown = page;
    }
  }

  return shown;
};

export const scrollAfterZoom = (
  sizes: PageSize[],
  from: number,
  to: number,
  scrollTop: number,
  viewHeight: number
): number => {
  if (sizes.length === 0 || from === to) return scrollTop;

  const before = slotTops(sizes, from);
  const after = slotTops(sizes, to);
  const middle = scrollTop + viewHeight / 2;
  const slot = slotAt(before, middle);
  const into = middle - before[slot];
  const pageBefore = before[slot + 1] - before[slot] - PAGE_GAP_PX;
  const pageAfter = after[slot + 1] - after[slot] - PAGE_GAP_PX;
  const intoAfter =
    into <= PAGE_GAP_PX || pageBefore <= 0
      ? into
      : PAGE_GAP_PX + ((into - PAGE_GAP_PX) / pageBefore) * pageAfter;

  return Math.max(0, after[slot] + intoAfter - viewHeight / 2);
};

const listWidth = (
  sizes: PageSize[],
  scale: number,
  viewWidth: number
): number =>
  sizes.reduce(
    (widest, size) =>
      Math.max(widest, shownSize(size, scale).width + PAGE_GAP_PX * 2),
    viewWidth
  );

export const scrollLeftAfterZoom = (
  sizes: PageSize[],
  from: number,
  to: number,
  scrollLeft: number,
  viewWidth: number
): number => {
  if (sizes.length === 0 || from === to || viewWidth <= 0) return scrollLeft;

  const before = listWidth(sizes, from, viewWidth);
  const after = listWidth(sizes, to, viewWidth);

  return Math.max(
    0,
    ((scrollLeft + viewWidth / 2) / before) * after - viewWidth / 2
  );
};
