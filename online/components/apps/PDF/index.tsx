import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Controls from "components/apps/PDF/Controls";
import {
  pagesBetween,
  pageShown,
  scrollAfterZoom,
  scrollLeftAfterZoom,
  slotTops,
} from "components/apps/PDF/layout";
import { PDF_LIBRARY } from "components/apps/PDF/library/config";
import Page from "components/apps/PDF/Page";
import StyledPDF from "components/apps/PDF/StyledPDF";
import usePDF from "components/apps/PDF/usePDF";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import useFileDrop from "components/system/Files/FileManager/useFileDrop";
import Library from "components/system/Library/Library";
import useLibraryFile from "components/system/Library/useLibraryFile";
import useLibraryLink from "components/system/Library/useLibraryLink";
import { useProcess, useProcessesActions } from "contexts/process";


const AHEAD_VIEWS = 1;

const Viewer: FC<ComponentProcessProps> = ({ id }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const { argument } = useProcessesActions();
  const { scale = 1 } = useProcess(id);
  const { draw, forget, sizes } = usePDF(id, containerRef);
  const [view, setView] = useState({ height: 0, top: 0 });
  const scrolledRef = useRef({ left: 0, top: 0 });
  const zoomedRef = useRef({ scale, sizes });
  const tops = slotTops(sizes, scale);
  const ahead = view.height * AHEAD_VIEWS;
  const [first, last] = pagesBetween(
    tops,
    view.top - ahead,
    view.top + view.height + ahead
  );
  const shown = pageShown(tops, view.top, view.height);

  useEffect(() => {
    const container = containerRef.current;
    let frame = 0;
    const measure = (): void => {
      frame = 0;

      if (container) {
        const { clientHeight, scrollTop } = container;

        setView((now) =>
          now.height === clientHeight && now.top === scrollTop
            ? now
            : { height: clientHeight, top: scrollTop }
        );
      }
    };
    const onChange = (): void => {
      if (container) {
        scrolledRef.current = {
          left: container.scrollLeft,
          top: container.scrollTop,
        };
      }
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const resized =
      container && typeof ResizeObserver === "function"
        ? new ResizeObserver(onChange)
        : undefined;

    onChange();
    container?.addEventListener("scroll", onChange, { passive: true });
    if (container) resized?.observe(container);

    return () => {
      cancelAnimationFrame(frame);
      container?.removeEventListener("scroll", onChange);
      resized?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (shown > 0) argument(id, "page", shown);
  }, [argument, id, shown]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const before = zoomedRef.current;

    zoomedRef.current = { scale, sizes };

    if (!container || before.sizes !== sizes || before.scale === scale) {
      return;
    }

    const { clientHeight, clientWidth } = container;
    const { left, top } = scrolledRef.current;

    container.scrollTop = scrollAfterZoom(
      sizes,
      before.scale,
      scale,
      top,
      clientHeight
    );
    container.scrollLeft = scrollLeftAfterZoom(
      sizes,
      before.scale,
      scale,
      left,
      clientWidth
    );
    scrolledRef.current = {
      left: container.scrollLeft,
      top: container.scrollTop,
    };
    setView({ height: clientHeight, top: container.scrollTop });
  }, [scale, sizes]);

  return (
    <>
      <StyledPDF
        ref={containerRef}
        aria-label="Pages"
        role="region"
        tabIndex={0}
        {...useFileDrop({ id })}
      >
        <ol className="pages">
          {sizes.map((size, index) => (
            <Page
              // eslint-disable-next-line react/no-array-index-key -- a page is its place in the file
              key={index}
              draw={draw}
              forget={forget}
              near={index + 1 >= first && index + 1 <= last}
              page={index + 1}
              scale={scale}
              size={size}
            />
          ))}
        </ol>
      </StyledPDF>
      <Controls id={id} />
    </>
  );
};

const PDF: FC<ComponentProcessProps> = ({ id }) => {
  const { libraryItem, url } = useProcess(id);
  const { catalog, file } = useLibraryFile(url);
  const link = useLibraryLink(id, PDF_LIBRARY);

  return file ? (
    <Viewer key={file} id={id} />
  ) : (
    <Library
      catalog={catalog}
      config={PDF_LIBRARY}
      id={id}
      link={link}
      request={libraryItem}
    />
  );
};

export default PDF;
