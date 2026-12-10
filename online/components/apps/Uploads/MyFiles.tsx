import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import MyFileRow from "components/apps/Uploads/MyFileRow";
import useNextPage from "components/apps/Uploads/useNextPage";
import { useProcessesActions } from "contexts/process";
import {
  loadSyncRecords,
  serverSyncSnapshot,
  subscribeSync,
  syncSnapshot,
} from "utils/apps/fileSync";
import {
  MY_FILES_FILTERS,
  myFilesCounts,
  type MyFilesFilter,
  myFilesOf,
  myFilesShown,
} from "utils/apps/myAutonomiFiles";
import { listAntFiles, type ListedAntFile } from "utils/apps/privateAntFiles";
import {
  serverUploadsSnapshot,
  subscribeUploads,
  uploadsSnapshot,
} from "utils/apps/uploads";


export const MY_FILES_TITLE = "My files on Autonomi";
export const MY_FILES_PAGE = 50;
export const FIND_FROM = 10;
export const FIND_LABEL = "Find a file";
export const REFRESH_TEXT = "Refresh";
export const LOOKING_TEXT =
  "Looking for Autonomi files (.ant) in your folders…";
export const MY_FILES_EMPTY_TEXT =
  "No files on Autonomi yet. Files you upload, and Autonomi files (.ant) in your folders, are listed here.";
export const LINK_NOTE =
  "A private file's link holds its key, as its Autonomi file does: whoever has either can read the file.";
export const NONE_SHOWN_TEXTS: Readonly<
  Record<Exclude<MyFilesFilter, "all">, string>
> = {
  ant: "No Autonomi files (.ant) in your folders.",
  private: "No private files.",
  public: "No public files.",
};

export const noMatchText = (query: string): string =>
  `No file matches "${query.trim()}".`;

export const LOOK_AGAIN_MS = 1500;

const NO_ANT_FILES: readonly ListedAntFile[] = [];

const emptyTextOf = ({
  filter,
  listed,
  looked,
  query,
  shown,
}: {
  filter: MyFilesFilter;
  listed: number;
  looked: boolean;
  query: string;
  shown: number;
}): string => {
  if (listed === 0) return looked ? MY_FILES_EMPTY_TEXT : "";
  if (shown > 0) return "";
  if (query.trim() !== "") return noMatchText(query);

  return filter === "all" ? "" : NONE_SHOWN_TEXTS[filter];
};

const MyFiles: FC = () => {
  const { loaded, records } = useSyncExternalStore(
    subscribeSync,
    syncSnapshot,
    serverSyncSnapshot
  );
  const { earlier } = useSyncExternalStore(
    subscribeUploads,
    uploadsSnapshot,
    serverUploadsSnapshot
  );
  const { open } = useProcessesActions();
  const [antFiles, setAntFiles] = useState<readonly ListedAntFile[]>();
  const [looking, setLooking] = useState(false);
  const [filter, setFilter] = useState<MyFilesFilter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(MY_FILES_PAGE);
  const listRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLLIElement>(null);
  const mounted = useRef(false);
  const running = useRef(false);
  const lookAgain = useRef(false);
  const lookedWith = useRef<string>(undefined);
  const files = useMemo(
    () =>
      myFilesOf({
        antFiles: antFiles ?? NO_ANT_FILES,
        history: earlier,
        records,
      }),
    [antFiles, earlier, records]
  );
  const counts = useMemo(() => myFilesCounts(files), [files]);
  const shownFiles = useMemo(
    () => myFilesShown(files, filter, query),
    [files, filter, query]
  );
  const hasMore = shownFiles.length > shown;
  const showMore = useCallback(
    (): void => setShown((count) => count + MY_FILES_PAGE),
    []
  );
  const openUrl = useCallback(
    (url: string): void => open("AutonomiBrowser", { url }),
    [open]
  );
  const openFolder = useCallback(
    (folder: string): void => open("FileExplorer", { url: folder }),
    [open]
  );

  const look = useCallback(async (): Promise<void> => {
    if (running.current) {
      lookAgain.current = true;
      return;
    }

    running.current = true;
    setLooking(true);
    try {
      do {
        lookAgain.current = false;
        // eslint-disable-next-line no-await-in-loop
        const found = await listAntFiles();

        if (mounted.current) setAntFiles(found);
      } while (lookAgain.current && mounted.current);
    } finally {
      running.current = false;
      if (mounted.current) setLooking(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    loadSyncRecords();
    look();

    return () => {
      mounted.current = false;
    };
  }, [look]);

  const changes = `${records.size} ${earlier.length} ${earlier[0]?.id ?? ""}`;

  useEffect(() => {
    let timer = 0;

    if (loaded && lookedWith.current === undefined) {
      lookedWith.current = changes;
    } else if (loaded && changes !== lookedWith.current) {
      lookedWith.current = changes;
      timer = window.setTimeout(() => {
        look();
      }, LOOK_AGAIN_MS);
    }

    return () => window.clearTimeout(timer);
  }, [changes, loaded, look]);

  useNextPage({ endRef, hasMore, listRef, showMore, shown });

  const choose = (next: MyFilesFilter): void => {
    setFilter(next);
    setShown(MY_FILES_PAGE);
  };
  const emptyText = emptyTextOf({
    filter,
    listed: files.length,
    looked: !looking && antFiles !== undefined,
    query,
    shown: shownFiles.length,
  });

  return (
    <>
      <div className="files-bar">
        <div aria-label="Files shown" className="kinds" role="group">
          {MY_FILES_FILTERS.map(({ id, label }) => (
            <button
              key={id}
              aria-pressed={filter === id}
              onClick={() => choose(id)}
              type="button"
            >
              {label}
              <span className="count">{counts[id]}</span>
            </button>
          ))}
        </div>
        {(files.length > FIND_FROM || query !== "") && (
          <input
            aria-label={FIND_LABEL}
            className="find"
            onChange={({ target }) => {
              setQuery(target.value);
              setShown(MY_FILES_PAGE);
            }}
            placeholder={FIND_LABEL}
            type="search"
            value={query}
          />
        )}
        <button
          className="refresh"
          disabled={looking}
          onClick={() => {
            look();
          }}
          type="button"
        >
          {REFRESH_TEXT}
        </button>
      </div>
      {looking && (
        <p className="looking" role="status">
          {LOOKING_TEXT}
        </p>
      )}
      {shownFiles.some(({ kind }) => kind === "private") && (
        <p className="note">{LINK_NOTE}</p>
      )}
      <div ref={listRef} className="list">
        {emptyText !== "" && <p className="empty">{emptyText}</p>}
        {shownFiles.length > 0 && (
          <ul aria-label={MY_FILES_TITLE}>
            {shownFiles.slice(0, shown).map((file) => (
              <MyFileRow
                key={file.id}
                file={file}
                onOpen={openUrl}
                onOpenFolder={openFolder}
              />
            ))}
            {hasMore && (
              <li ref={endRef} className="more">
                <button onClick={showMore} type="button">
                  {`Show more (${shownFiles.length - shown} left)`}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </>
  );
};

export default memo(MyFiles);
