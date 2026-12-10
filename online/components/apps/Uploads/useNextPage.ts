import { type RefObject, useEffect } from "react";

const NEXT_PAGE_MARGIN = "0px 0px 240px 0px";

const useNextPage = ({
  endRef,
  hasMore,
  listRef,
  showMore,
  shown,
}: {
  endRef: RefObject<HTMLElement | null>;
  hasMore: boolean;
  listRef: RefObject<HTMLElement | null>;
  showMore: () => void;
  shown: number;
}): void => {
  useEffect(() => {
    const end = endRef.current;
    const observer =
      hasMore && end && typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some(({ isIntersecting }) => isIntersecting)) {
                showMore();
              }
            },
            { root: listRef.current, rootMargin: NEXT_PAGE_MARGIN }
          )
        : undefined;

    if (end) observer?.observe(end);

    return () => observer?.disconnect();
  }, [endRef, hasMore, listRef, showMore,   shown]);
};

export default useNextPage;
