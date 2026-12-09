import { useEffect, useState } from "react";


type Seen = { element: Element; inView: boolean };

const watchView = (
  element: Element,
  tell: (seen: Seen) => void
): (() => void) => {
  const observer = new IntersectionObserver((entries) => {
    const entry = entries.at(-1);

    if (entry) tell({ element, inView: entry.isIntersecting });
  });

  observer.observe(element);

  return () => observer.disconnect();
};

const useInView = (element?: Element): boolean => {
  const [seen, setSeen] = useState<Seen>();

  useEffect(
    () =>
      element && typeof IntersectionObserver === "function"
        ? watchView(element, setSeen)
        : undefined,
    [element]
  );

  return seen !== undefined && seen.element === element && seen.inView;
};

export default useInView;
