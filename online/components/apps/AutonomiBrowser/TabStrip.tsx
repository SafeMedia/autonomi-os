import { useRef, useState } from "react";
import StyledTabStrip from "components/apps/AutonomiBrowser/StyledTabStrip";
import { type Tab, tabLabel } from "components/apps/AutonomiBrowser/tabs";
import { useMenuActions } from "contexts/menu";
import Button from "styles/common/Button";
import { MENU_SEPERATOR } from "utils/constants";
import { label } from "utils/functions";


export const NEW_TAB_LABEL = "New tab";
export const CLOSE_TAB_LABEL = "Close tab";
export const DUPLICATE_TAB_LABEL = "Duplicate tab";
export const CLOSE_OTHER_TABS_LABEL = "Close other tabs";
export const CLOSE_TABS_RIGHT_LABEL = "Close tabs to the right";
export const DRAG_THRESHOLD = 5;

type TabStripProps = {
  activeId: string;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseRight: (id: string) => void;
  onDuplicate: (id: string) => void;
  onMove: (from: number, to: number) => void;
  onNew: () => void;
  tabs: Tab[];
};

type Slot = { left: number; middle: number; right: number; span: number };

type Drag = {
  from: number;
  id: string;
  moved: boolean;
  pointerId: number;
  slots: Slot[];
  startX: number;
};

type Dragging = { dx: number; from: number; id: string; to: number };

const slotsOf = (items: Element[]): Slot[] =>
  items.map((item, index) => {
    const { left, width } = item.getBoundingClientRect();
    const next = items[index + 1]?.getBoundingClientRect().left;

    return {
      left,
      middle: left + width / 2,
      right: left + width,
      span: next === undefined ? width : next - left,
    };
  });

const within = (slots: Slot[], from: number, dx: number): number =>
  Math.max(
    slots[0].left - slots[from].left,
    Math.min(slots[slots.length - 1].right - slots[from].right, dx)
  );

const placeOf = (slots: Slot[], from: number, dx: number): number => {
  const middle = slots[from].middle + dx;
  let to = from;

  if (dx > 0) {
    for (let index = from + 1; index < slots.length; index += 1) {
      if (middle >= slots[index].middle) to = index;
    }
  } else {
    for (let index = from - 1; index >= 0; index -= 1) {
      if (middle <= slots[index].middle) to = index;
    }
  }

  return to;
};

const shiftOf = (
  { from, to }: Dragging,
  slots: Slot[],
  index: number
): number => {
  if (index > from && index <= to) return -slots[from].span;
  if (index < from && index >= to) return slots[from].span;

  return 0;
};

const TabStrip: FC<TabStripProps> = ({
  activeId,
  onActivate,
  onClose,
  onCloseOthers,
  onCloseRight,
  onDuplicate,
  onMove,
  onNew,
  tabs,
}) => {
  const { contextMenu } = useMenuActions();
  const dragRef = useRef<Drag>(undefined);
  const [dragging, setDragging] = useState<Dragging>();
  const last = tabs.length - 1;
  const menuOf = (tab: Tab, index: number): ReturnType<typeof contextMenu> =>
    contextMenu?.(() => [
      { action: onNew, label: NEW_TAB_LABEL },
      { action: () => onDuplicate(tab.id), label: DUPLICATE_TAB_LABEL },
      MENU_SEPERATOR,
      { action: () => onClose(tab.id), label: CLOSE_TAB_LABEL },
      {
        action: () => onCloseOthers(tab.id),
        disabled: tabs.length < 2,
        label: CLOSE_OTHER_TABS_LABEL,
      },
      {
        action: () => onCloseRight(tab.id),
        disabled: index === last,
        label: CLOSE_TABS_RIGHT_LABEL,
      },
    ]);
  const onPointerDown = (
    event: React.PointerEvent<HTMLLIElement>,
    tab: Tab,
    index: number
  ): void => {
    if (event.button !== 0) return;

    dragRef.current = {
      from: index,
      id: tab.id,
      moved: false,
      pointerId: event.pointerId,
      slots: slotsOf([...(event.currentTarget.parentElement?.children ?? [])]),
      startX: event.clientX,
    };

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // empty
    }
  };
  const onPointerMove = (event: React.PointerEvent<HTMLLIElement>): void => {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) return;

    const dx = within(drag.slots, drag.from, event.clientX - drag.startX);

    if (!drag.moved) {
      if (Math.abs(dx) < DRAG_THRESHOLD) return;

      drag.moved = true;
    }

    setDragging({
      dx,
      from: drag.from,
      id: drag.id,
      to: placeOf(drag.slots, drag.from, dx),
    });
  };
  const endDrag = (event: React.PointerEvent<HTMLLIElement>): void => {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) return;

    dragRef.current = undefined;
    setDragging(undefined);
  };
  const onPointerUp = (event: React.PointerEvent<HTMLLIElement>): void => {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) return;

    endDrag(event);

    if (drag.moved) {
      const to = placeOf(
        drag.slots,
        drag.from,
        within(drag.slots, drag.from, event.clientX - drag.startX)
      );

      if (to !== drag.from) onMove(drag.from, to);
    } else {
      onActivate(drag.id);
    }
  };
  const onKeyDown = (
    event: React.KeyboardEvent<HTMLLIElement>,
    index: number
  ): void => {
    const neighbour =
      event.key === "ArrowLeft"
        ? index - 1
        : event.key === "ArrowRight"
          ? index + 1
          : undefined;

    if (neighbour !== undefined) {
      const tab = tabs[neighbour];

      if (tab) {
        onActivate(tab.id);
        (
          event.currentTarget.parentElement?.children[neighbour] as
            HTMLElement | undefined
        )?.focus();
      }
      event.preventDefault();
    } else if (
      (event.key === "Enter" || event.key === " ") &&
      event.target === event.currentTarget
    ) {
      onActivate(tabs[index].id);
      event.preventDefault();
    }
  };
  const styleOf = (
    index: number,
    tab: Tab
  ): React.CSSProperties | undefined => {
    if (!dragging) return undefined;
    if (tab.id === dragging.id) {
      return { transform: `translateX(${dragging.dx}px)`, transition: "none" };
    }

    const shift = shiftOf(dragging, dragRef.current?.slots ?? [], index);

    return shift ? { transform: `translateX(${shift}px)` } : undefined;
  };

  return (
    <StyledTabStrip aria-label="Tabs">
      <ul className={dragging ? "dragging" : undefined} role="tablist">
        {tabs.map((tab, index) => {
          const name = tabLabel(tab);
          const active = tab.id === activeId;

          return (
            <li
              key={tab.id}
              aria-selected={active}
              className={dragging?.id === tab.id ? "dragging" : undefined}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  onClose(tab.id);
                }
              }}
              onKeyDown={(event) => onKeyDown(event, index)}
              onPointerCancel={endDrag}
              onPointerDown={(event) => onPointerDown(event, tab, index)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              role="tab"
              style={styleOf(index, tab)}
              tabIndex={active ? 0 : -1}
              title={name}
              {...menuOf(tab, index)}
            >
              <span>{name}</span>
              <button
                aria-label={CLOSE_TAB_LABEL}
                className="tab-close"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
                onPointerDown={(event) => event.stopPropagation()}
                title={`Close ${name}`}
                type="button"
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
      <Button
        className="new-tab"
        onClick={onNew}
        {...label("Open a new tab", NEW_TAB_LABEL)}
      >
        +
      </Button>
    </StyledTabStrip>
  );
};

export default TabStrip;
