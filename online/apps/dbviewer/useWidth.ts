import { useCallback, useEffect, useState } from "react";


const observe = (
  element: HTMLElement,
  setWidth: (width: number) => void
): (() => void) => {
  const observer = new ResizeObserver(([entry]) => {
    if (entry) setWidth(Math.round(entry.contentRect.width));
  });

  observer.observe(element);

  return () => observer.disconnect();
};

const useWidth = (): [
  (element: HTMLElement | null) => void,
  number | undefined,
] => {
  const [element, setElement] = useState<HTMLElement>();
  const [width, setWidth] = useState<number>();
  const ref = useCallback(
    (node: HTMLElement | null): void => setElement(node ?? undefined),
    []
  );

  useEffect(
    () =>
      element && typeof ResizeObserver === "function"
        ? observe(element, setWidth)
        : undefined,
    [element]
  );

  return [ref, width];
};

export default useWidth;
