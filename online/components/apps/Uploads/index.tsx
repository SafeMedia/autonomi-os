import {
  memo,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import MyFiles, { MY_FILES_TITLE } from "components/apps/Uploads/MyFiles";
import StyledUploads from "components/apps/Uploads/StyledUploads";
import useNextPage from "components/apps/Uploads/useNextPage";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import StyledButton from "components/system/Dialogs/StyledButton";
import UploadRow from "components/system/Uploads/UploadRow";
import { useProcessesActions } from "contexts/process";
import {
  clearUploadsHistory,
  dismissUploadsInterrupted,
  groupUploads,
  loadUploadsHistory,
  serverUploadsSnapshot,
  startNewUploadsHistory,
  subscribeUploads,
  UPLOADS_HISTORY_BROKEN_TEXT,
  UPLOADS_INTERRUPTED_TEXT,
  uploadsSnapshot,
} from "utils/apps/uploads";
import { label } from "utils/functions";


export const START_NEW_LIST = "Start a new list";

export const UPLOADS_PAGE = 50;

export const EMPTY_TEXT =
  "No uploads yet. Files you upload to Autonomi appear here.";
export const CLEAR_QUESTION =
  "Clear the list of earlier uploads? The files stay on the Autonomi network, and the addresses of the public ones in Autonomi uploads.md.";

export const UPLOADS_TABS = [
  { id: "uploads", label: "Uploads" },
  { id: "files", label: MY_FILES_TITLE },
] as const;

type UploadsTab = (typeof UPLOADS_TABS)[number]["id"];

const tabFor = (key: string, index: number): number => {
  switch (key) {
    case "ArrowRight":
      return (index + 1) % UPLOADS_TABS.length;
    case "ArrowLeft":
      return (index - 1 + UPLOADS_TABS.length) % UPLOADS_TABS.length;
    case "Home":
      return 0;
    case "End":
      return UPLOADS_TABS.length - 1;
    default:
      return -1;
  }
};

const UploadsList: FC = () => {
  const { current, earlier } = useSyncExternalStore(
    subscribeUploads,
    uploadsSnapshot,
    serverUploadsSnapshot
  );
  const { open } = useProcessesActions();
  const [shown, setShown] = useState(UPLOADS_PAGE);
  const [asking, setAsking] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLLIElement>(null);
  const nowId = useId();
  const earlierId = useId();
  const hasMore = earlier.length > shown;
  const showMore = useCallback(
    (): void => setShown((count) => count + UPLOADS_PAGE),
    []
  );
  const openAddress = useCallback(
    (address: string): void => open("AutonomiBrowser", { url: address }),
    [open]
  );
  const clear = useCallback((): void => {
    setAsking(false);
    setShown(UPLOADS_PAGE);
    clearUploadsHistory();
  }, []);

  useNextPage({ endRef, hasMore, listRef, showMore, shown });

  return (
    <div ref={listRef} className="list">
      {current.length === 0 && earlier.length === 0 && (
        <p className="empty">{EMPTY_TEXT}</p>
      )}
      {current.length > 0 && (
        <section aria-labelledby={nowId}>
          <header>
            <h3 id={nowId}>Uploading now</h3>
          </header>
          <ul>
            {groupUploads(current).map(({ item, items }) => (
              <UploadRow
                key={item.id}
                item={item}
                items={items}
                onOpen={openAddress}
                detailed
              />
            ))}
          </ul>
        </section>
      )}
      {earlier.length > 0 && (
        <section aria-labelledby={earlierId}>
          <header>
            <h3 id={earlierId}>Earlier</h3>
            <button
              className="clear"
              disabled={asking}
              onClick={() => setAsking(true)}
              type="button"
            >
              Clear list
            </button>
          </header>
          {asking && (
            <div aria-label="Confirm" className="confirm" role="group">
              <p>{CLEAR_QUESTION}</p>
              <div className="buttons">
                <StyledButton onClick={clear} type="button">
                  Clear
                </StyledButton>
                <StyledButton onClick={() => setAsking(false)} type="button">
                  Cancel
                </StyledButton>
              </div>
            </div>
          )}
          <ul>
            {earlier.slice(0, shown).map((item) => (
              <UploadRow
                key={item.id}
                item={item}
                onOpen={openAddress}
                detailed
              />
            ))}
            {hasMore && (
              <li ref={endRef} className="more">
                <button onClick={showMore} type="button">
                  {`Show more (${earlier.length - shown} left)`}
                </button>
              </li>
            )}
          </ul>
        </section>
      )}
    </div>
  );
};

const Uploads: FC<ComponentProcessProps> = () => {
  const { historyBroken, interrupted } = useSyncExternalStore(
    subscribeUploads,
    uploadsSnapshot,
    serverUploadsSnapshot
  );
  const [tab, setTab] = useState<UploadsTab>("uploads");
  const tabsRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const panelId = `${baseId}panel`;
  const tabId = (id: UploadsTab): string => `${baseId}tab-${id}`;
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const next = tabFor(
      event.key,
      UPLOADS_TABS.findIndex(({ id }) => id === tab)
    );

    if (next === -1) return;

    event.preventDefault();
    setTab(UPLOADS_TABS[next].id);
    tabsRef.current?.querySelectorAll("button")[next]?.focus();
  };

  useEffect(() => {
    loadUploadsHistory();
  }, []);

  return (
    <StyledUploads>
      {interrupted && (
        <div className="notice" role="status">
          <span>{UPLOADS_INTERRUPTED_TEXT}</span>
          <button
            className="dismiss"
            onClick={dismissUploadsInterrupted}
            type="button"
            {...label("Dismiss")}
          >
            ×
          </button>
        </div>
      )}
      {historyBroken && (
        <div className="notice" role="status">
          <span>{UPLOADS_HISTORY_BROKEN_TEXT}</span>
          <button
            className="fix"
            onClick={startNewUploadsHistory}
            type="button"
          >
            {START_NEW_LIST}
          </button>
        </div>
      )}
      <div
        ref={tabsRef}
        aria-label="Lists"
        className="tabs"
        onKeyDown={onKeyDown}
        role="tablist"
        tabIndex={-1}
      >
        {UPLOADS_TABS.map(({ id, label: name }) => (
          <button
            key={id}
            aria-controls={panelId}
            aria-selected={id === tab}
            id={tabId(id)}
            onClick={() => setTab(id)}
            role="tab"
            tabIndex={id === tab ? 0 : -1}
            type="button"
          >
            {name}
          </button>
        ))}
      </div>
      <div
        aria-labelledby={tabId(tab)}
        className="pane"
        id={panelId}
        role="tabpanel"
      >
        {tab === "uploads" ? <UploadsList /> : <MyFiles />}
      </div>
    </StyledUploads>
  );
};

export default memo(Uploads);
