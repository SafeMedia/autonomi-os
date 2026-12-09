import { Fragment, memo, useMemo, useRef, useState } from "react";
import {
  BOOKMARKS_TITLE,
  BOOKMARKS_URL,
  type BuiltInUrl,
  CATALOGS_URL,
  SEARCH_TITLE,
  searchTitle,
  SITE_MAKER_TITLE,
  SITE_MAKER_URL,
} from "components/apps/AutonomiBrowser/builtInPages";
import {
  CatalogImportRow,
  useCatalogImport,
} from "components/apps/AutonomiBrowser/CatalogImport";
import { type FollowedLink } from "components/apps/AutonomiBrowser/functions";
import { type FollowLink } from "components/apps/AutonomiBrowser/PageView";
import {
  luckyPick,
  markMatches,
  queryWords,
  searchEntries,
  type SearchEntry,
  snippetOf,
} from "components/apps/AutonomiBrowser/search";
import { countText } from "components/apps/AutonomiBrowser/searchCatalogs";
import useSearchCatalogs from "components/apps/AutonomiBrowser/useSearchCatalogs";
import { autonomiLink } from "utils/apps/autonomiLinks";
import { getFormattedSize } from "utils/functions";


export const SEARCH_BOX_LABEL = "Search addresses";
export const SEARCH_BUTTON_LABEL = "Search";
export const LUCKY_LABEL = "Lucky pick";
export const CLEAR_LABEL = "Clear the search";
export const IMPORT_CATALOG_LABEL = "Import catalog";
export const CATALOGS_LINK_LABEL = "Catalogs";
export const CORNER_LABEL = "AutoSearch's pages";
export const RESULTS_LABEL = "Results";
export const HOME_LABEL = "AutoSearch home";
export const NO_CATALOGS_TEXT =
  "No address catalogs to search yet: import one, or make one in the Catalog Crafter.";
export const NO_RESULTS_HINT =
  "Try other words, or fewer of them, or import a catalog that lists what you are looking for.";

export const searchingText = (addresses: number, catalogs: number): string =>
  `Searching ${countText(addresses, catalogs)}.`;

export const resultsText = (count: number): string =>
  count === 1 ? "1 result" : `${count} results`;

export const noResultsText = (query: string): string =>
  `Nothing in your catalogs matches "${query}".`;

const Logo: FC = () => (
  <>
    <svg
      aria-hidden="true"
      className="mark"
      viewBox="0 0 48 48"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="20" cy="20" r="13" />
      <path d="M30 30l12 12" />
    </svg>
    <span className="word">
      <span className="word-auto">Auto</span>
      <span className="word-search">Search</span>
    </span>
  </>
);

const MagnifierIcon: FC = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
  </svg>
);

const Marked: FC<{ text: string; words: readonly string[] }> = ({
  text,
  words,
}) => (
  <>
    {markMatches(text, words).map((piece, index) =>
      piece.match ? (
        // eslint-disable-next-line react/no-array-index-key
        <b key={index}>{piece.text}</b>
      ) : (
        // eslint-disable-next-line react/no-array-index-key
        <Fragment key={index}>{piece.text}</Fragment>
      )
    )}
  </>
);

type SearchPageProps = {
  onLink: FollowLink;
  onSearch: (text: string) => void;
  query: string;
};

const SearchPage: FC<SearchPageProps> = ({ onLink, onSearch, query }) => {
  const sectionRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(query);
  const [importing, setImporting] = useState(false);
  const { catalogs, entries, ready, refresh } = useSearchCatalogs();
  const importState = useCatalogImport(refresh);
  const words = useMemo(() => queryWords(query), [query]);
  const results = useMemo(
    () => searchEntries(entries, query),
    [entries, query]
  );
  const follow = (link: FollowedLink, event: React.MouseEvent): void => {
    if (event.type === "auxclick" && event.button !== 1) return;

    event.preventDefault();
    if (sectionRef.current) {
      onLink(link, event.nativeEvent, sectionRef.current);
    }
  };
  const openEntry = (entry: SearchEntry, event: React.MouseEvent): void =>
    follow(
      { address: entry.address, kind: "autonomi", name: entry.title },
      event
    );
  const openPage = (
    url: BuiltInUrl,
    name: string,
    event: React.MouseEvent
  ): void => follow({ kind: "builtIn", name, url }, event);
  const lucky = (event: React.MouseEvent): void => {
    const pick = luckyPick(entries);

    if (pick) openEntry(pick, event);
  };
  const corner = (
    <nav aria-label={CORNER_LABEL} className="corner">
      <a
        href={BOOKMARKS_URL}
        onAuxClick={(event) => openPage(BOOKMARKS_URL, BOOKMARKS_TITLE, event)}
        onClick={(event) => openPage(BOOKMARKS_URL, BOOKMARKS_TITLE, event)}
      >
        {BOOKMARKS_TITLE}
      </a>
      <a
        href={SITE_MAKER_URL}
        onAuxClick={(event) =>
          openPage(SITE_MAKER_URL, SITE_MAKER_TITLE, event)
        }
        onClick={(event) => openPage(SITE_MAKER_URL, SITE_MAKER_TITLE, event)}
      >
        {SITE_MAKER_TITLE}
      </a>
      <a
        href={CATALOGS_URL}
        onAuxClick={(event) =>
          openPage(CATALOGS_URL, CATALOGS_LINK_LABEL, event)
        }
        onClick={(event) => openPage(CATALOGS_URL, CATALOGS_LINK_LABEL, event)}
      >
        {CATALOGS_LINK_LABEL}
      </a>
      <button
        aria-expanded={importing}
        onClick={() => setImporting((shown) => !shown)}
        type="button"
      >
        {IMPORT_CATALOG_LABEL}
      </button>
    </nav>
  );
  const box = (
    <form
      className="box"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(text);
      }}
      role="search"
    >
      <MagnifierIcon />
      <input
        ref={inputRef}
        aria-label={SEARCH_BOX_LABEL}
        autoComplete="off"
        onChange={({ target }) => setText(target.value)}
        spellCheck={false}
        type="text"
        value={text}
      />
      {text && (
        <button
          aria-label={CLEAR_LABEL}
          className="clear"
          onClick={() => {
            setText("");
            inputRef.current?.focus();
          }}
          type="button"
        >
          ×
        </button>
      )}
    </form>
  );
  const count =
    entries.length > 0
      ? searchingText(entries.length, catalogs.length)
      : ready
        ? NO_CATALOGS_TEXT
        : "";

  if (!query) {
    return (
      <section
        ref={sectionRef}
        aria-label={SEARCH_TITLE}
        className="search home"
      >
        {corner}
        <div className="middle">
          <h1 aria-label={SEARCH_TITLE} className="logo">
            <Logo />
          </h1>
          {box}
          <div className="buttons">
            <button onClick={() => onSearch(text)} type="button">
              {SEARCH_BUTTON_LABEL}
            </button>
            <button
              disabled={entries.length === 0}
              onClick={lucky}
              type="button"
            >
              {LUCKY_LABEL}
            </button>
          </div>
          <p className="count" role="status">
            {count}
          </p>
          {importing && <CatalogImportRow state={importState} />}
        </div>
      </section>
    );
  }

  return (
    <section
      ref={sectionRef}
      aria-label={searchTitle(query)}
      className="search results"
    >
      <header>
        <h1 className="logo">
          <button
            aria-label={HOME_LABEL}
            onClick={() => onSearch("")}
            type="button"
          >
            <Logo />
          </button>
        </h1>
        {box}
        {corner}
      </header>
      {importing && <CatalogImportRow state={importState} />}
      {(ready || entries.length > 0) &&
        (results.length === 0 ? (
          <div className="none">
            <p role="status">{noResultsText(query)}</p>
            <p>{entries.length === 0 ? NO_CATALOGS_TEXT : NO_RESULTS_HINT}</p>
          </div>
        ) : (
          <>
            <p className="count" role="status">
              {resultsText(results.length)}
            </p>
            <ol aria-label={RESULTS_LABEL} className="results">
              {results.map(({ entry }) => {
                const link = autonomiLink(entry.address);
                const snippet = snippetOf(entry.description, words);
                const meta = [
                  entry.author,
                  entry.size === undefined
                    ? undefined
                    : getFormattedSize(entry.size),
                  `In ${entry.catalog.title}`,
                ].filter(Boolean);

                return (
                  <li key={entry.address}>
                    <p className="site">
                      {entry.website && (
                        <span className="website">{entry.website}</span>
                      )}
                      <a
                        className="address"
                        href={link}
                        onAuxClick={(event) => openEntry(entry, event)}
                        onClick={(event) => openEntry(entry, event)}
                      >
                        {link}
                      </a>
                    </p>
                    <h3>
                      <a
                        href={link}
                        onAuxClick={(event) => openEntry(entry, event)}
                        onClick={(event) => openEntry(entry, event)}
                      >
                        <Marked text={entry.title} words={words} />
                      </a>
                    </h3>
                    {snippet && (
                      <p className="snippet">
                        <Marked text={snippet} words={words} />
                      </p>
                    )}
                    <p className="meta">{meta.join(" · ")}</p>
                  </li>
                );
              })}
            </ol>
          </>
        ))}
    </section>
  );
};

export default memo(SearchPage);
