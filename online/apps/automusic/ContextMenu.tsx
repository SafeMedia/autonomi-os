import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";


export type MenuItem =
  | {
      danger?: boolean;
      disabled?: boolean;
      hint?: string;
      kind?: "item";
      label: string;
      onSelect: () => void;
    }
  | { kind: "heading"; label: string }
  | { kind: "separator" };

type ContextMenuProps = {
  at: { x: number; y: number };
  items: MenuItem[];
  label: string;
  onClose: () => void;
};

const MARGIN = 8;

const ContextMenu: FC<ContextMenuProps> = ({ at, items, label, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(at);

  useLayoutEffect(() => {
    const menu = ref.current;
    const host =
      (menu?.offsetParent as HTMLElement | null) ?? document.documentElement;

    if (!menu) return;

    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const maxX = host.clientWidth - width - MARGIN;
    const maxY = host.clientHeight - height - MARGIN;

    setPlace({
      x: Math.max(MARGIN, Math.min(at.x, maxX)),
      y: Math.max(MARGIN, Math.min(at.y, maxY)),
    });
    (
      menu.querySelector<HTMLElement>("button:not(:disabled)") ?? menu
    ).focus();
  }, [at]);

  useEffect(() => {
    const onPointer = (event: PointerEvent): void => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }

      const buttons = [
        ...(ref.current?.querySelectorAll<HTMLButtonElement>(
          "button:not(:disabled)"
        ) ?? []),
      ];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        const next = buttons[(index + step + buttons.length) % buttons.length];

        next?.focus();
      } else if (event.key === "Home") {
        buttons[0]?.focus();
      } else if (event.key === "End") {
        buttons.at(-1)?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);

    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      aria-label={label}
      className="menu"
      role="menu"
      style={{ left: place.x, top: place.y }}
      tabIndex={-1}
    >
      {items.map((item, index) => {
        if (item.kind === "separator") {
          // eslint-disable-next-line react/no-array-index-key
          return <hr key={`separator-${index}`} />;
        }
        if (item.kind === "heading") {
          return (
            <span key={`heading-${item.label}`} className="menu-heading">
              {item.label}
            </span>
          );
        }

        const itemKey = `${index}-${item.label}`;

        return (
          <button
            key={itemKey}
            className={`menu-item${item.danger ? " danger" : ""}`}
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
            role="menuitem"
            type="button"
          >
            <span>{item.label}</span>
            {item.hint && <span className="hint">{item.hint}</span>}
          </button>
        );
      })}
    </div>
  );
};

export default memo(ContextMenu);
