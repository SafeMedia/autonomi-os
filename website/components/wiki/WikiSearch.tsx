"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import styles from "./Wiki.module.css";

type Entry = { h: string; s: string; t: string; u: string; x: string };

type Result = { entry: Entry; score: number };

const INDEX_URL = "/developers/search.json";
const MOST_RESULTS = 8;

let loading: Promise<Entry[]> | undefined;

function loadIndex(): Promise<Entry[]> {
  loading ??= fetch(INDEX_URL)
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<Entry[]>;
    })
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
  return loading;
}

const termsOf = (query: string) => [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];

function find(entries: Entry[], query: string): Result[] {
  const terms = termsOf(query);
  if (terms.length === 0) return [];
  const results: Result[] = [];

  for (const entry of entries) {
    const title = entry.t.toLowerCase();
    const heading = entry.h.toLowerCase();
    const text = entry.x.toLowerCase();
    let score = 0;
    let all = true;

    for (const term of terms) {
      const inTitle = title.includes(term);
      const inHeading = heading.includes(term);
      const inText = text.includes(term);
      if (!inTitle && !inHeading && !inText) {
        all = false;
        break;
      }
      score += (inHeading ? 8 : 0) + (inTitle ? 5 : 0) + (inText ? 1 : 0);
      if (heading.startsWith(term) || title.startsWith(term)) score += 2;
    }
    if (!all) continue;
    if (heading === query.toLowerCase().trim()) score += 10;
    if (!entry.h) score += 1;
    results.push({ entry, score });
  }

  return results.sort((a, b) => b.score - a.score).slice(0, MOST_RESULTS);
}

function Snippet({ text, terms }: { text: string; terms: string[] }) {
  const lower = text.toLowerCase();
  const first = terms.map((term) => lower.indexOf(term)).filter((at) => at >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, first - 50);
  const slice = text.slice(start, start + 150);
  const pattern = new RegExp(`(${terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  const parts = slice.split(pattern);

  return (
    <span className={styles.resultText}>
      {start > 0 ? "…" : ""}
      {parts.map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : part))}
      {start + 150 < text.length ? "…" : ""}
    </span>
  );
}

export function WikiSearch({ wide = false }: { wide?: boolean }) {
  const id = useId();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => (entries ? find(entries, query) : []), [entries, query]);
  const terms = useMemo(() => termsOf(query), [query]);

  const load = useCallback(() => {
    if (entries || failed) return;
    loadIndex().then(setEntries, () => setFailed(true));
  }, [entries, failed]);

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(?:input|textarea|select)$/i.test(target.tagName))) return;
      const box = input.current;
      if (!box || box.offsetParent === null) return;
      event.preventDefault();
      box.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function go(url: string) {
    setOpen(false);
    setQuery("");
    router.push(url);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      const chosen = results[active];
      if (chosen) {
        event.preventDefault();
        go(chosen.entry.u);
      }
    } else if (event.key === "Escape") {
      if (query) setQuery("");
      else input.current?.blur();
      setOpen(false);
    }
  }

  const showList = open && query.trim() !== "";
  const listId = `${id}-results`;

  return (
    <div
      className={`${styles.search} ${wide ? styles.searchWide : ""}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label htmlFor={`${id}-input`} className="sr-only">
        Search the developer docs
      </label>
      <input
        ref={input}
        id={`${id}-input`}
        className={styles.searchInput}
        type="search"
        autoComplete="off"
        spellCheck={false}
        placeholder="Search the docs"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${id}-r${active}` : undefined}
        value={query}
        onFocus={() => {
          load();
          setOpen(true);
        }}
        onChange={(event) => {
          load();
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      <kbd className={styles.searchKey} aria-hidden="true">
        /
      </kbd>
      {showList ? (
        <div className={styles.results}>
          {failed ? (
            <p className={styles.resultNote}>The search index could not be loaded. The menu still leads to every page.</p>
          ) : !entries ? (
            <p className={styles.resultNote}>Loading…</p>
          ) : results.length === 0 ? (
            <p className={styles.resultNote}>Nothing found for “{query.trim()}”.</p>
          ) : null}
          <ul id={listId} role="listbox" aria-label="Search results" className={styles.resultList}>
            {results.map(({ entry }, i) => (
              <li key={entry.u} id={`${id}-r${i}`} role="option" aria-selected={i === active}>
                <Link
                  href={entry.u}
                  tabIndex={-1}
                  className={`${styles.result} ${i === active ? styles.resultActive : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => {
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  <span className={styles.resultTitle}>{entry.h || entry.t}</span>
                  <span className={styles.resultWhere}>
                    {entry.s} · {entry.t}
                  </span>
                  {entry.x ? <Snippet text={entry.x} terms={terms} /> : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
