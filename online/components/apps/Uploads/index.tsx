import {
  memo,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import StyledUploads from "components/apps/Uploads/StyledUploads";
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
const NEXT_PAGE_MARGIN = "0px 0px 240px 0px";

export const EMPTY_TEXT =
  "No uploads yet. Files you upload to Autonomi appear here.";
export const CLEAR_QUESTION =
  "Clear the list of earlier uploads? The files stay on the Autonomi network, and the addresses of the public ones in Autonomi uploads.md.";

const Uploads: FC<ComponentProcessProps> = () => {
  const { current, earlier, historyBroken, interrupted } = useSyncExternalStore(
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

  useEffect(() => {
    loadUploadsHistory();
  }, []);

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
  }, [hasMore, showMore,   shown]);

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
    </StyledUploads>
  );
};

export default memo(Uploads);
