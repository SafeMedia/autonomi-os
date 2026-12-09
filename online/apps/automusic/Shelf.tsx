import { memo, type ReactNode, useLayoutEffect, useRef } from "react";


type ShelfProps = {
  actions?: ReactNode;
  children: ReactNode;
  columns: number;
  onShowAll?: () => void;
  scrolledTo?: boolean;
  title: string;
};

const Shelf: FC<ShelfProps> = ({
  actions,
  children,
  columns,
  onShowAll,
  scrolledTo = false,
  title,
}) => {
  const sectionRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (scrolledTo) {
      sectionRef.current?.scrollIntoView?.({
        behavior: "instant",
        block: "start",
      });
    }
  }, [scrolledTo]);

  return (
    <section ref={sectionRef} aria-label={title} className="section">
      <div className="section-head">
        <h2 className="section-title">{title}</h2>
        {actions}
        {onShowAll && (
          <button className="show-all" onClick={onShowAll} type="button">
            Show all
          </button>
        )}
      </div>
      <div
        className="shelf"
        style={{ "--am-columns": columns } as React.CSSProperties}
      >
        {children}
      </div>
    </section>
  );
};

export default memo(Shelf);

export const columnsFor = (width: number): number =>
  Math.max(2, Math.min(6, Math.floor((width - 48 + 16) / (180 + 16))));
