import {
  memo,
  type RefObject,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
} from "react";
import { shortAddress } from "apps/dbviewer/format";
import {
  BackIcon,
  CloseIcon,
  ForwardIcon,
  GearIcon,
  PlusIcon,
  SearchIcon,
} from "apps/dbviewer/icons";
import KindIcon from "apps/dbviewer/KindIcon";
import {
  indexedText,
  type Source,
  sourceLine,
  statusText,
} from "apps/dbviewer/openSource";
import { confirmDialog, copyText } from "apps/dbviewer/os";
import { parseQuery } from "apps/dbviewer/search";
import {
  countText,
  type Result,
  searchSources,
  tablesOf,
} from "apps/dbviewer/searchAll";
import { type Settings } from "apps/dbviewer/settings";
import SourceChips from "apps/dbviewer/SourceChips";
import { type SourcesHandle } from "apps/dbviewer/useSources";


export const SEARCH_PLACEHOLDER = "Search the sources";
export const ADD_SOURCES_BUTTON = "Add sources";
export const RAW_VIEWER_BUTTON = "Raw viewer";
export const ALL_TABLES_LABEL = "All tables";
export const TABLE_FILTER_LABEL = "Table";
export const PREVIOUS_LABEL = "Previous";
export const NEXT_LABEL = "Next";
export const CLEAR_LABEL = "Clear the search";
export const NO_SOURCES_TEXT = "No source is open: add one with + Add sources.";
export const OVERVIEW_TITLE = "Sources";
export const noResultsText = (query: string): string =>
  `No results for “${query.trim()}”.`;
export const HINTS: readonly string[] = [
  "Try fewer words, or other words.",
  "Put a phrase in quotes: “new york”.",
  "Leave a word out with a minus: -draft.",
  "Look in one table or source: table:places, source:trips.",
];
export const alsoInText = (columns: readonly string[]): string =>
  `also in: ${columns.join(", ")}`;
const PAGER_WINDOW = 10;

type SearchPageProps = {
  boxRef: RefObject<HTMLInputElement | null>;
  canGoBack: boolean;
  canGoForward: boolean;
  onAddSources: () => void;
  onBack: () => void;
  onDetails: (source: Source) => void;
  onForward: () => void;
  onNavigate: (query: string, page: number) => void;
  onRaw: (source?: Source, table?: string, row?: number) => void;
  onSettings: () => void;
  onStart: () => void;
  onUpload: (source: Source) => void;
  page: number;
  query: string;
  settings: Readonly<Settings>;
  sources: SourcesHandle;
};

export const pagerPages = (page: number, pages: number): number[] => {
  const start = Math.max(0, Math.min(page - Math.floor(PAGER_WINDOW / 2), pages - PAGER_WINDOW));
  const end = Math.min(pages, start + PAGER_WINDOW);

  return Array.from({ length: end - start }, (_page, index) => start + index);
};

const SearchPage: FC<SearchPageProps> = ({
  boxRef,
  canGoBack,
  canGoForward,
  onAddSources,
  onBack,
  onDetails,
  onForward,
  onNavigate,
  onRaw,
  onSettings,
  onStart,
  onUpload,
  page,
  query,
  settings,
  sources,
}) => {
  const [text, setText] = useState(query);
  const [table, setTable] = useState("");
  const [followed, setFollowed] = useState(query);

  if (followed !== query) {
    setFollowed(query);
    setText(query);
  }
  const deferred = useDeferredValue(text);
  const open = sources.sources;
  const parsed = useMemo(
    () => parseQuery(deferred, settings.prefixMatch),
    [deferred, settings.prefixMatch]
  );
  const tables = useMemo(() => tablesOf(open), [open]);
  const shownTable = tables.includes(table) ? table : undefined;
  const outcome = useMemo(
    () =>
      searchSources(
        open,
        parsed,
        deferred === query ? page : 0,
        settings.resultsPerPage,
        shownTable
      ),
    [deferred, open, page, parsed, query, settings.resultsPerPage, shownTable]
  );
  const searching = parsed.match !== undefined;


  const submit = useCallback(
    (event: React.SyntheticEvent): void => {
      event.preventDefault();
      onNavigate(text, 0);
      sources.noteQuery(text);
    },
    [onNavigate, sources, text]
  );
  const clear = useCallback((): void => {
    setText("");
    onNavigate("", 0);
    boxRef.current?.focus();
  }, [boxRef, onNavigate]);
  const copyAddress = useCallback((source: Source): void => {
    const { address } = source.record;

    if (address) {
      copyText(address)
        .catch(() => {
        // empty
      });
    }
  }, []);
  const remove = useCallback(
    (source: Source): void => {
      confirmDialog(`Remove ${source.record.name} from DBViewer? Its file stays in the folder.`)
        .then((agreed) =>
          agreed ? sources.removeSource(source.record.id) : undefined
        )
        .catch(() => {
        // empty
      });
    },
    [sources]
  );

  const resultItem = (result: Result): React.JSX.Element => (
    <article key={result.key} className="result">
      <p className="crumbs">{result.crumbs}</p>
      <h3 style={{ margin: 0 }}>
        <button
          className="result-title"
          onClick={() => onRaw(result.source, result.table, result.rid)}
          type="button"
        >
          {result.title}
        </button>
      </h3>
      <p className="snippet">
        {result.snippet.map((part, index) =>
          part.marked ? (
            // eslint-disable-next-line react/no-array-index-key
            <b key={index}>{part.text}</b>
          ) : (
            // eslint-disable-next-line react/no-array-index-key
            <span key={index}>{part.text}</span>
          )
        )}
      </p>
      {result.columns.length > 0 && (
        <p className="result-cols">{alsoInText(result.columns)}</p>
      )}
    </article>
  );

  let body: React.JSX.Element;

  if (open.length === 0) {
    body = (
      <div className="empty">
        <p>{NO_SOURCES_TEXT}</p>
        <div className="buttons">
          <button className="pill primary" onClick={onAddSources} type="button">
            <PlusIcon size={16} />
            {ADD_SOURCES_BUTTON}
          </button>
        </div>
      </div>
    );
  } else if (!searching) {
    body = (
      <section aria-label={OVERVIEW_TITLE} className="overview">
        {open.map((source) => {
          const { record, status } = source;
          const partial = source.indexInfo ? indexedText(source.indexInfo) : undefined;
          const state = statusText(status);

          return (
            <div key={record.id} className="source-card">
              <h3>
                <KindIcon kind={record.kind} size={18} />
                <span>{record.name}</span>
                {source.db?.modified && <span className="badge">Modified</span>}
              </h3>
              <p>{sourceLine(source)}</p>
              {record.address && <p>from Autonomi · {shortAddress(record.address)}</p>}
              {partial && <p>{partial}</p>}
              {state && (
                <p className={status.kind === "failed" ? "alert" : undefined} role="status">
                  {state}
                </p>
              )}
              {!record.inSearch && <p>Not searched (its chip switches it on).</p>}
              <div className="card-actions">
                <button className="pill" onClick={() => onRaw(source)} type="button">
                  {RAW_VIEWER_BUTTON}
                </button>
              </div>
            </div>
          );
        })}
      </section>
    );
  } else if (outcome.total === 0) {
    body = (
      <div className="results">
        <p className="count">{countText(0, outcome.ms)}</p>
        <p>{noResultsText(deferred)}</p>
        <ul className="hints">
          {HINTS.map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ul>
      </div>
    );
  } else {
    body = (
      <div className="results">
        <p className="count" role="status">
          {countText(outcome.total, outcome.ms)}
        </p>
        {outcome.results.map(resultItem)}
        {outcome.pages > 1 && (
          <nav aria-label="Pages" className="pager">
            <button
              className="page-button"
              disabled={outcome.page === 0}
              onClick={() => onNavigate(text, outcome.page - 1)}
              type="button"
            >
              {PREVIOUS_LABEL}
            </button>
            {pagerPages(outcome.page, outcome.pages).map((number) => (
              <button
                key={number}
                aria-current={number === outcome.page ? "page" : undefined}
                className="page-button"
                onClick={() => onNavigate(text, number)}
                type="button"
              >
                {number + 1}
              </button>
            ))}
            <button
              className="page-button"
              disabled={outcome.page >= outcome.pages - 1}
              onClick={() => onNavigate(text, outcome.page + 1)}
              type="button"
            >
              {NEXT_LABEL}
            </button>
          </nav>
        )}
      </div>
    );
  }

  return (
    <div className="search">
      <header className="bar">
        <div className="history-buttons">
          <button
            aria-label="Back"
            className="icon-button"
            disabled={!canGoBack}
            onClick={onBack}
            type="button"
          >
            <BackIcon size={18} />
          </button>
          <button
            aria-label="Forward"
            className="icon-button"
            disabled={!canGoForward}
            onClick={onForward}
            type="button"
          >
            <ForwardIcon size={18} />
          </button>
        </div>
        <button
          aria-label="DBViewer: the start screen"
          className="wordmark small"
          onClick={onStart}
          type="button"
        >
          <span className="wordmark-db">DB</span>Viewer
        </button>
        <form
          aria-label="Search"
          className="box"
          onSubmit={submit}
          role="search"
        >
          <SearchIcon size={18} />
          <input
            ref={boxRef}
            aria-label={SEARCH_PLACEHOLDER}
            autoComplete="off"
            className="box-input"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && text !== "") {
                event.stopPropagation();
                clear();
              }
            }}
            placeholder={SEARCH_PLACEHOLDER}
            spellCheck={false}
            type="text"
            value={text}
          />
          {text !== "" && (
            <button
              aria-label={CLEAR_LABEL}
              className="box-clear"
              onClick={clear}
              type="button"
            >
              <CloseIcon size={16} />
            </button>
          )}
        </form>
        <div className="bar-actions">
          <button className="pill accent" onClick={onAddSources} type="button">
            <PlusIcon size={16} />
            {ADD_SOURCES_BUTTON}
          </button>
          <button className="pill" onClick={() => onRaw()} type="button">
            {RAW_VIEWER_BUTTON}
          </button>
          <button
            aria-label="Settings"
            className="icon-button"
            onClick={onSettings}
            title="Settings"
            type="button"
          >
            <GearIcon size={22} />
          </button>
        </div>
      </header>
      <SourceChips
        downloading={sources.downloading !== undefined}
        onAdd={onAddSources}
        onCopyAddress={copyAddress}
        onDetails={onDetails}
        onRaw={(source) => onRaw(source)}
        onRedownload={(source) => {
          sources.redownload(source.record.id).catch(() => {
        // empty
      });
        }}
        onRemove={remove}
        onToggle={(source) =>
          sources.setInSearch(source.record.id, !source.record.inSearch)
        }
        onUpload={onUpload}
        sources={open}
      />
      {tables.length > 1 && (
        <div className="filter-row">
          <label htmlFor="table-filter">{TABLE_FILTER_LABEL}</label>
          <select
            className="select"
            id="table-filter"
            onChange={(event) => setTable(event.target.value)}
            value={shownTable ?? ""}
          >
            <option value="">{ALL_TABLES_LABEL}</option>
            {tables.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}
      {sources.problem && (
        <p className="alert" role="alert" style={{ padding: "10px 20px 0" }}>
          {sources.problem}
        </p>
      )}
      <div className="search-body">{body}</div>
    </div>
  );
};

export default memo(SearchPage);
