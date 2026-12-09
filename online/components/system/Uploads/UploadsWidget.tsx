import {
  memo,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import useOpenUploads from "components/apps/Uploads/useOpenUploads";
import StyledUploadsWidget from "components/system/Uploads/StyledUploadsWidget";
import UploadRow from "components/system/Uploads/UploadRow";
import {
  groupUploads,
  isActiveUpload,
  nextWidgetChange,
  serverUploadsSnapshot,
  subscribeUploads,
  type UploadGroup,
  type UploadItem,
  uploadsSnapshot,
  widgetSelection,
} from "utils/apps/uploads";
import { label } from "utils/functions";


const isInside = (element: Element | null, target: unknown): boolean =>
  Boolean(element && target instanceof Node && element.contains(target));

export const summaryText = (
  current: readonly UploadGroup[],
  total: number
): string => {
  const uploading = current.filter(({ item }) => isActiveUpload(item)).length;
  const waiting = current.length - uploading;
  const done = Math.max(0, total - current.length);

  return [
    uploading > 0 ? `${uploading} uploading` : "",
    waiting > 0 ? `${waiting} waiting for Resume` : "",
    done > 0 ? `${done} done` : "",
  ]
    .filter(Boolean)
    .join(", ");
};

export const widgetShown = (items: readonly UploadItem[]): Set<string> =>
  new Set(items.map(({ id, state }) => `${id}:${state}`));

export const showsSomethingNew = (
  items: readonly UploadItem[],
  closedOn?: ReadonlySet<string>
): boolean =>
  !closedOn || items.some(({ id, state }) => !closedOn.has(`${id}:${state}`));

const CloseIcon: FC = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 10 10"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d="M10.2.7L9.5 0 5.1 4.4.7 0 0 .7l4.4 4.4L0 9.5l.7.7 4.4-4.4 4.4 4.4.7-.7-4.4-4.4z" />
  </svg>
);

const ChevronIcon: FC = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 10 10"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d="M5 7.4.6 3l.7-.7L5 6l3.7-3.7.7.7z" />
  </svg>
);

const UploadsWidget: FC = () => {
  const snapshot = useSyncExternalStore(
    subscribeUploads,
    uploadsSnapshot,
    serverUploadsSnapshot
  );
  const openUploads = useOpenUploads();
  const widgetRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const listId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const [closedOn, setClosedOn] = useState<ReadonlySet<string>>();
  const [pointedAt, setPointedAt] = useState(false);
  const [focused, setFocused] = useState(false);
  const [heldSince, setHeldSince] = useState<number>();
  const [expiries, setExpiries] = useState(0);
  const now = Date.now();
  const { more, rows, total } = widgetSelection(snapshot, now, heldSince);
  const shownItems = [
    ...snapshot.current,
    ...rows
      .flatMap(({ items }) => items)
      .filter(({ id }) => !snapshot.current.some((item) => item.id === id)),
  ];
  const toggle = useCallback(
    (): void => setCollapsed((wasCollapsed) => !wasCollapsed),
    []
  );
  const close = (): void => {
    setClosedOn(widgetShown(shownItems));
    setPointedAt(false);
    setFocused(false);
  };

  useEffect(() => {
    setHeldSince((since) =>
      pointedAt || focused ? (since ?? Date.now()) : undefined
    );
  }, [focused, pointedAt]);

  useEffect(() => {
    if (focused && !isInside(widgetRef.current, document.activeElement)) {
      setFocused(false);
    }
  }, [  collapsed, focused,   snapshot]);

  useEffect(() => {
    if (total === 0) {
      setPointedAt(false);
      setFocused(false);
    }
  }, [total]);

  useEffect(() => {
    const next =
      heldSince === undefined
        ? nextWidgetChange(snapshot, Date.now())
        : undefined;
    const timer =
      next === undefined
        ? 0
        : window.setTimeout(
            () => setExpiries((count) => count + 1),
            Math.max(0, next - Date.now())
          );

    return () => window.clearTimeout(timer);
  }, [heldSince, snapshot,   expiries]);

  // eslint-disable-next-line unicorn/no-null
  if (total === 0 || !showsSomethingNew(shownItems, closedOn)) return null;

  return (
    <StyledUploadsWidget
      ref={widgetRef}
      aria-labelledby={titleId}
      onBlur={({ relatedTarget }) => {
        if (!isInside(widgetRef.current, relatedTarget)) setFocused(false);
      }}
      onClick={(event) => event.stopPropagation()}
      onFocus={() => setFocused(true)}
      onMouseDown={(event) => event.preventDefault()}
      onPointerEnter={() => setPointedAt(true)}
      onPointerLeave={() => setPointedAt(false)}
    >
      <header>
        <button
          className="title"
          id={titleId}
          onClick={openUploads}
          title="Open the Uploads window"
          type="button"
        >
          Uploads
        </button>
        <button
          aria-controls={listId}
          aria-expanded={!collapsed}
          className="toggle"
          onClick={toggle}
          type="button"
          {...label(collapsed ? "Show the uploads" : "Hide the uploads")}
        >
          <ChevronIcon />
        </button>
        <button
          className="toggle"
          onClick={close}
          type="button"
          {...label(
            "Close: the uploads stay in the Uploads window, in the Start Menu",
            "Close"
          )}
        >
          <CloseIcon />
        </button>
      </header>
      {collapsed ? (
        <button
          className="more"
          id={listId}
          onClick={openUploads}
          title="Open the Uploads window"
          type="button"
        >
          {summaryText(groupUploads(snapshot.current), total)}
        </button>
      ) : (
        <>
          <ul id={listId}>
            {rows.map(({ item, items }) => (
              <UploadRow key={item.id} item={item} items={items} />
            ))}
          </ul>
          {more > 0 && (
            <button
              className="more"
              onClick={openUploads}
              title="Open the Uploads window"
              type="button"
            >
              {`+${more} more`}
            </button>
          )}
        </>
      )}
    </StyledUploadsWidget>
  );
};

export default memo(UploadsWidget);
