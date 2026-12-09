import { useCallback, useEffect, useRef, useState } from "react";


export type WindowFullscreen = {
  fullscreen: boolean;
  setFullscreen: (on: boolean) => Promise<boolean>;
};

const isFullscreen = (element: Element | null): boolean =>
  Boolean(element) && document.fullscreenElement === element;

const useWindowFullscreen = (
  element: React.RefObject<HTMLElement | null>,
  onChange?: (on: boolean) => void
): WindowFullscreen => {
  const [shown, setShown] = useState(false);
  const shownRef = useRef(false);
  const onChangeRef = useRef(onChange);

  onChangeRef.current = onChange;

  useEffect(() => {
    const target = element.current;
    const changed = (): void => {
      const on = isFullscreen(target);

      if (on === shownRef.current) return;

      shownRef.current = on;
      setShown(on);
      onChangeRef.current?.(on);
    };

    document.addEventListener("fullscreenchange", changed);

    return () => {
      document.removeEventListener("fullscreenchange", changed);
      if (isFullscreen(target)) {
        document.exitFullscreen().catch(() => {
          // empty
        });
      }
    };
  }, [element]);

  const setFullscreen = useCallback(
    async (on: boolean): Promise<boolean> => {
      const target = element.current;

      if (!target) return false;

      try {
        if (on && !isFullscreen(target)) {
          await target.requestFullscreen();
        } else if (!on && isFullscreen(target)) {
          await document.exitFullscreen();
        }
      } catch {
        // empty
      }

      return isFullscreen(target);
    },
    [element]
  );

  return { fullscreen: shown, setFullscreen };
};

export default useWindowFullscreen;
