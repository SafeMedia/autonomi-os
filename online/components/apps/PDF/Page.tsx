// eslint-disable-next-line no-restricted-imports -- every page of a long book is in the list, and only those whose props change re-render
import { memo, useEffect, useRef } from "react";
import { type PageSize, shownSize } from "components/apps/PDF/layout";
import { type PdfPages, releaseCanvas } from "components/apps/PDF/usePDF";


type PageProps = Pick<PdfPages, "draw" | "forget"> & {
  near: boolean;
  page: number;
  scale: number;
  size: PageSize;
};

const Page: FC<PageProps> = ({ draw, forget, near, page, scale, size }) => {
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sheet = sheetRef.current;
    const controller = new AbortController();

    if (sheet && near) {
      draw(page, scale, controller.signal)
        .then((canvas) => {
          if (!canvas) return;
          if (controller.signal.aborted) {
            releaseCanvas(canvas);
            return;
          }

          const drawn = [...sheet.querySelectorAll("canvas")];

          sheet.append(canvas);
          drawn.forEach(releaseCanvas);
        })
        .catch(() => {
          // empty
        });
    } else if (sheet?.querySelector("canvas")) {
      sheet.querySelectorAll("canvas").forEach(releaseCanvas);
      forget(page);
    }

    return () => controller.abort();
  }, [draw, forget, near, page, scale]);

  useEffect(() => {
    const sheet = sheetRef.current;

    return () => sheet?.querySelectorAll("canvas").forEach(releaseCanvas);
  }, []);

  return (
    <li>
      <div ref={sheetRef} className="sheet" style={shownSize(size, scale)} />
    </li>
  );
};

export default memo(Page);
