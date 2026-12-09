import {
  type KeyboardEvent,
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type SqlValue } from "sql.js";
import {
  type ColumnInfo,
  isTextType,
  type Order,
  type RowKey,
  type RowsPage,
  type RunResult,
  type TableInfo,
  VIEW_READ_ONLY_TEXT,
} from "apps/dbviewer/database";
import { getFormattedSize, plural, shortAddress } from "apps/dbviewer/format";
import {
  BackIcon,
  ForwardIcon,
  GearIcon,
  PlusIcon,
  SearchIcon,
  SortIcon,
} from "apps/dbviewer/icons";
import KindIcon from "apps/dbviewer/KindIcon";
import { type Source, statusText } from "apps/dbviewer/openSource";
import { confirmDialog } from "apps/dbviewer/os";
import { type SourcesHandle } from "apps/dbviewer/useSources";
import { type View } from "apps/dbviewer/useViewHistory";


export const RAW_TITLE = "Raw viewer";
export const SEARCH_BACK_LABEL = "Search";
export const FILTER_LABEL = "Filter";
export const FILTER_PLACEHOLDER = "text in any column, or where …";
export const ADD_ROW_LABEL = "Add row";
export const DELETE_ROW_LABEL = "Delete row";
export const SQL_LABEL = "SQL";
export const SCHEMA_LABEL = "Schema";
export const SAVE_LABEL = "Save";
export const SAVE_AS_LABEL = "Save as…";
export const EXPORT_LABEL = "Export…";
export const UPLOAD_LABEL = "Upload new version…";
export const RUN_LABEL = "Run";
export const PREV_LABEL = "‹ Prev";
export const NEXT_LABEL = "Next ›";
export const NULL_TEXT = "NULL";
export const SET_NULL_LABEL = "Set NULL";
export const MODIFIED_TEXT = "Modified — unsaved (Ctrl+S)";
export const NO_SOURCE_TEXT = "No source is open: add one with + Add sources.";
export const NO_TABLES_TEXT = "This source has no tables.";
export const SQL_HINT = "SQL · Ctrl+Enter runs";
export const EDIT_IN_CONSOLE_LABEL = "Edit in console";
export const ADD_SOURCES_LABEL = "+ Add sources";
export const PAGE_ROWS = 100;
const HIGHLIGHT_MS = 2000;
const MAX_CONSOLE_ROWS = 500;

export const deleteRowText = (table: string): string =>
  `Delete this row of ${table}? Save writes the change to the file.`;
export const rowsText = (
  from: number,
  to: number,
  total: number,
  all?: number
): string =>
  `rows ${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()}${
    all !== undefined && all !== total
      ? ` (filtered from ${all.toLocaleString()})`
      : ""
  }`;
export const ranText = (result: RunResult): string => {
  const parts: string[] = [];

  if (result.changed > 0) parts.push(`${plural(result.changed, "row")} changed`);
  if (result.columns.length > 0) {
    parts.push(`${plural(result.rows.length, "row")} returned`);
  }
  if (parts.length === 0) {
    parts.push(`${plural(result.statements, "statement")} run`);
  }

  return `${parts.join(" · ")} in ${Math.max(1, Math.round(result.ms))} ms`;
};
export const blobText = (bytes: Uint8Array): string =>
  `BLOB · ${getFormattedSize(bytes.byteLength)}`;
export const lastVersionText = (address: string, at: string): string =>
  `Last version on Autonomi: ${shortAddress(address)} · ${at.slice(0, 10)}`;
export const badgeText = ({ primaryKey, type }: ColumnInfo): string =>
  `${type || "ANY"}${primaryKey ? " · PK" : ""}`;

export const isNumeric = (cell: SqlValue): boolean =>
  typeof cell === "number" ||
  (typeof cell === "string" && /^-?\d+(?:\.\d+)?$/.test(cell.trim()));

export const valueTyped = (text: string, before: SqlValue): SqlValue =>
  typeof before === "number" && text.trim() !== "" && !Number.isNaN(Number(text))
    ? Number(text)
    : text;

type Place = { source: string; table: string };
type Editing = { column: string; key: RowKey; value: string };
type Ran = { error: string } | { result: RunResult };

type RawViewerProps = {
  canGoBack: boolean;
  canGoForward: boolean;
  compact: boolean;
  onAddSources: () => void;
  onBack: () => void;
  onForward: () => void;
  onNavigate: (source: string, table: string, row?: number) => void;
  onSearch: () => void;
  onSettings: () => void;
  onStart: () => void;
  onUpload: (source: Source) => void;
  sources: SourcesHandle;
  view: View;
};

const firstTable = (source?: Source): string | undefined =>
  source?.tables.find(({ kind }) => kind === "table")?.name ??
  source?.tables[0]?.name;

const keyText = (key: RowKey | undefined, index: number): string =>
  key === undefined ? `row-${index}` : JSON.stringify(key);

const RawViewer: FC<RawViewerProps> = ({
  canGoBack,
  canGoForward,
  compact,
  onAddSources,
  onBack,
  onForward,
  onNavigate,
  onSearch,
  onSettings,
  onStart,
  onUpload,
  sources,
  view,
}) => {
  const open = sources.sources;
  const wanted =
    view.kind === "raw" ? { row: view.row, source: view.source, table: view.table } : {};
  const [place, setPlace] = useState<Place | undefined>(() => {
    const source = open.find(({ record }) => record.id === wanted.source) ?? open[0];
    const table = wanted.table ?? firstTable(source);

    return source && table ? { source: source.record.id, table } : undefined;
  });
  const [followed, setFollowed] = useState(wanted);
  const [page, setPage] = useState(0);
  const [order, setOrder] = useState<Order>();
  const [filter, setFilter] = useState("");
  const [selectedKey, setSelectedKey] = useState<RowKey>();
  const [editing, setEditing] = useState<Editing>();
  const [showConsole, setShowConsole] = useState(false);
  const [showSchema, setShowSchema] = useState(false);
  const [sql, setSql] = useState("");
  const [ran, setRan] = useState<Ran>();
  const [notice, setNotice] = useState<{ alert?: boolean; text: string }>();
  const [highlight, setHighlight] = useState<number>();
  const [version, setVersion] = useState(0);
  const deferredFilter = useDeferredValue(filter);
  const sqlRef = useRef<HTMLTextAreaElement>(null);

  if (
    followed.source !== wanted.source ||
    followed.table !== wanted.table ||
    followed.row !== wanted.row
  ) {
    setFollowed(wanted);
    if (wanted.source && wanted.table) {
      setPlace({ source: wanted.source, table: wanted.table });
      setPage(0);
      setOrder(undefined);
      setFilter("");
    }
  }

  const source = open.find(({ record }) => record.id === place?.source) ?? open[0];
  const db = source?.db;
  const table: TableInfo | undefined =
    source?.tables.find(({ name }) => name === place?.table) ??
    source?.tables.find(({ name }) => name === firstTable(source));
  const readOnly = table?.kind === "view";
  const modified = db?.modified === true;

  const show = useCallback(
    (sourceId: string, tableName: string): void => {
      setPlace({ source: sourceId, table: tableName });
      setPage(0);
      setOrder(undefined);
      setFilter("");
      setSelectedKey(undefined);
      setEditing(undefined);
      onNavigate(sourceId, tableName);
    },
    [onNavigate]
  );

  const rows = useMemo((): { error?: string; page?: RowsPage } => {
    if (!db || !table) return {};

    try {
      return {
        page: db.rows({
          filter: deferredFilter,
          limit: PAGE_ROWS,
          offset: page * PAGE_ROWS,
          order,
          table: table.name,
        }),
      };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, deferredFilter, order, page, table, version]);

  useEffect((): (() => void) | undefined => {
    if (wanted.row === undefined || !db || !table || table.kind === "view") return undefined;

    try {
      const before = Number(
        db.select(`SELECT count(*) FROM "${table.name.replaceAll('"', '""')}" WHERE rowid < ?`, [
          wanted.row,
        ])[0]?.[0] ?? 0
      );

      setPage(Math.floor(before / PAGE_ROWS));
    } catch {
      // empty
    }
    setHighlight(wanted.row);

    const timer = setTimeout(() => setHighlight(undefined), HIGHLIGHT_MS);

    return () => clearTimeout(timer);
  }, [db, table, wanted.row, wanted.source, wanted.table]);

  const changed = useCallback(
    (rid?: number): void => {
      setVersion((now) => now + 1);
      if (source && table && rid !== undefined) {
        source.index?.reindexRow(table.name, rid);
      }
      if (source) sources.refresh(source.record.id);
    },
    [source, sources, table]
  );

  const commitEdit = useCallback(
    (value: SqlValue): void => {
      if (!editing || !db || !table) return;

      try {
        db.updateCell(table.name, editing.key, editing.column, value);
        changed(typeof editing.key === "number" ? editing.key : undefined);
        setNotice(undefined);
      } catch (error) {
        setNotice({ alert: true, text: error instanceof Error ? error.message : String(error) });
      }
      setEditing(undefined);
    },
    [changed, db, editing, table]
  );

  const addRow = useCallback((): void => {
    if (!db || !table || readOnly) return;

    try {
      const key = db.insertRow(table.name);

      changed(typeof key === "number" ? key : undefined);
      setSelectedKey(key);
      setNotice(undefined);
    } catch (error) {
      setNotice({ alert: true, text: error instanceof Error ? error.message : String(error) });
    }
  }, [changed, db, readOnly, table]);

  const deleteRow = useCallback((): void => {
    if (!db || !table || readOnly || selectedKey === undefined) return;

    confirmDialog(deleteRowText(table.name))
      .then((agreed) => {
        if (!agreed) return;

        db.deleteRow(table.name, selectedKey);
        changed(typeof selectedKey === "number" ? selectedKey : undefined);
        setSelectedKey(undefined);
      })
      .catch((error: unknown) => {
        setNotice({ alert: true, text: error instanceof Error ? error.message : String(error) });
      });
  }, [changed, db, readOnly, selectedKey, table]);

  const run = useCallback((): void => {
    if (!db || !source || sql.trim() === "") return;

    try {
      const result = db.run(sql);

      setRan({ result });
      if (/\b(?:insert|update|delete|replace|create|drop|alter)\b/i.test(sql)) {
        sources.reindex(source.record.id);
        setVersion((now) => now + 1);
      }
    } catch (error) {
      setRan({ error: error instanceof Error ? error.message : String(error) });
      sources.reindex(source.record.id);
      setVersion((now) => now + 1);
    }
  }, [db, source, sources, sql]);

  const told = useCallback(
    (outcome: Awaited<ReturnType<SourcesHandle["saveSource"]>>): void => {
      switch (outcome.kind) {
        case "saved":
          setNotice({ text: outcome.text });
          setVersion((now) => now + 1);
          break;
        case "refused":
          setNotice({ alert: true, text: outcome.text });
          break;
        default:
          break;
      }
    },
    []
  );
  const saveAs = useCallback((): void => {
    if (!source) return;
    sources.saveSourceAs(source.record.id).then(told).catch(() => {
      // empty
    });
  }, [source, sources, told]);
  const save = useCallback((): void => {
    if (!source) return;
    sources
      .saveSource(source.record.id)
      .then((outcome) => {
        if (outcome.kind === "needs-save-as") {
          saveAs();
        } else {
          told(outcome);
        }
      })
      .catch(() => {
        // empty
      });
  }, [saveAs, source, sources, told]);
  const exportCopy = useCallback((): void => {
    if (!source) return;
    sources.exportSource(source.record.id).then(told).catch(() => {
      // empty
    });
  }, [source, sources, told]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (modified) save();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [modified, save]);

  const sortBy = (column: string): void => {
    setPage(0);
    setOrder((now) => {
      if (now?.column !== column) return { column, direction: "asc" };

      return now.direction === "asc" ? { column, direction: "desc" } : undefined;
    });
  };

  const onEditorKey = (event: KeyboardEvent<HTMLInputElement>, before: SqlValue): void => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitEdit(valueTyped(event.currentTarget.value, before));
    } else if (event.key === "Escape") {
      event.stopPropagation();
      setEditing(undefined);
    }
  };

  const cellOf = (
    cell: SqlValue,
    column: ColumnInfo,
    key: RowKey | undefined,
    rowIndex: number
  ): React.JSX.Element => {
    const isEditing =
      editing !== undefined &&
      key !== undefined &&
      keyText(editing.key, rowIndex) === keyText(key, rowIndex) &&
      editing.column === column.name;
    const classes: string[] = [];

    if (isEditing) classes.push("editing");
    else if (cell === null) classes.push("null");
    else if (cell instanceof Uint8Array) classes.push("blob");
    else if (isNumeric(cell)) classes.push("num");

    return (
      <td
        key={column.name}
        className={classes.join(" ") || undefined}
        onDoubleClick={() => {
          if (!readOnly && key !== undefined && !(cell instanceof Uint8Array)) {
            setEditing({
              column: column.name,
              key,
              value: cell === null ? "" : String(cell),
            });
          }
        }}
        title={typeof cell === "string" && cell.length > 40 ? cell : undefined}
      >
        {isEditing ? (
          <span className="cell-editor">
            <input
              aria-label={`${column.name}, editing`}
              defaultValue={editing.value}
              onKeyDown={(event) => onEditorKey(event, cell)}
              type="text"
              autoFocus
            />
            { }
            {/* eslint-disable-next-line unicorn/no-null */}
            <button onClick={() => commitEdit(null)} type="button">
              {SET_NULL_LABEL}
            </button>
          </span>
        ) : cell === null ? (
          NULL_TEXT
        ) : cell instanceof Uint8Array ? (
          blobText(cell)
        ) : (
          String(cell)
        )}
      </td>
    );
  };

  const tree = open.map((listed) => {
    const state = statusText(listed.status);

    return (
      <div key={listed.record.id} className="tree-group" role="group">
        <p className="tree-source">
          <KindIcon kind={listed.record.kind} />
          <span>{listed.record.name}</span>
          {listed.db?.modified && <span className="badge">Modified</span>}
          {state && listed.status.kind !== "failed" && (
            <span className="dim">{state}</span>
          )}
        </p>
        {listed.tables.map((entry) => (
          <button
            key={entry.name}
            aria-current={
              source?.record.id === listed.record.id && table?.name === entry.name
                ? "true"
                : undefined
            }
            className="tree-item"
            onClick={() => show(listed.record.id, entry.name)}
            type="button"
          >
            <span>{entry.name}</span>
            <span className="dim">
              {entry.kind === "view" ? "view" : entry.rowCount.toLocaleString()}
            </span>
          </button>
        ))}
      </div>
    );
  });

  const columns = table?.columns ?? [];
  const pageRows = rows.page;
  const from = pageRows && pageRows.total > 0 ? page * PAGE_ROWS + 1 : 0;
  const to = pageRows ? page * PAGE_ROWS + pageRows.rows.length : 0;

  return (
    <div className="raw">
      <header className="raw-head">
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
        <span className="dim">{RAW_TITLE}</span>
        <span className="spacer" />
        <button className="pill" onClick={onSearch} type="button">
          <SearchIcon size={16} />
          {SEARCH_BACK_LABEL}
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
      </header>
      {compact && open.length > 0 && (
        <select
          aria-label="Source and table"
          className="select tree-select"
          onChange={(event) => {
            const [sourceId, tableName] = event.target.value.split("\u0000");

            if (sourceId && tableName) show(sourceId, tableName);
          }}
          value={source && table ? `${source.record.id}\u0000${table.name}` : ""}
        >
          {open.map((listed) => (
            <optgroup key={listed.record.id} label={listed.record.name}>
              {listed.tables.map((entry) => (
                <option key={entry.name} value={`${listed.record.id}\u0000${entry.name}`}>
                  {entry.name}
                  {entry.kind === "view" ? " (view)" : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
      <div className="raw-body">
        <nav aria-label="Sources and tables" className="tree">
          {tree}
          <button className="tree-add" onClick={onAddSources} type="button">
            {ADD_SOURCES_LABEL}
          </button>
        </nav>
        <main className="pane">
          {source && db && table ? (
            <>
              <div aria-label="Table" className="toolbar" role="toolbar">
                <h1>
                  {table.name} <span className="dim">· {source.record.name}</span>
                </h1>
                <label className="filter">
                  {FILTER_LABEL}
                  <input
                    aria-label="Filter rows"
                    onChange={(event) => {
                      setFilter(event.target.value);
                      setPage(0);
                    }}
                    placeholder={FILTER_PLACEHOLDER}
                    spellCheck={false}
                    type="text"
                    value={filter}
                  />
                </label>
                {readOnly && <span className="dim">{VIEW_READ_ONLY_TEXT}</span>}
                <span className="spacer" />
                <button className="pill" disabled={readOnly} onClick={addRow} type="button">
                  {ADD_ROW_LABEL}
                </button>
                <button
                  className="pill danger"
                  disabled={readOnly || selectedKey === undefined}
                  onClick={deleteRow}
                  type="button"
                >
                  {DELETE_ROW_LABEL}
                </button>
                <button
                  aria-pressed={showConsole}
                  className="pill"
                  onClick={() => setShowConsole((now) => !now)}
                  type="button"
                >
                  {SQL_LABEL}
                </button>
                <button
                  aria-pressed={showSchema}
                  className="pill"
                  onClick={() => setShowSchema((now) => !now)}
                  type="button"
                >
                  {SCHEMA_LABEL}
                </button>
                <span aria-hidden="true" className="divider" />
                <button className="pill primary" disabled={!modified} onClick={save} type="button">
                  {SAVE_LABEL}
                </button>
                <button className="pill" onClick={saveAs} type="button">
                  {SAVE_AS_LABEL}
                </button>
                <button className="pill" onClick={exportCopy} type="button">
                  {EXPORT_LABEL}
                </button>
                <button
                  className="pill accent"
                  onClick={() => onUpload(source)}
                  type="button"
                >
                  {UPLOAD_LABEL}
                </button>
              </div>
              <div className="grid-wrap">
                {rows.error ? (
                  <p className="alert" role="alert" style={{ padding: "16px 0", textAlign: "left" }}>
                    {rows.error}
                  </p>
                ) : (
                  <table aria-label={`Rows of ${table.name}`} className="grid">
                    <thead>
                      <tr>
                        {columns.map((column) => {
                          const numeric = !isTextType(column.type) && !/BLOB/i.test(column.type);
                          const sorted = order?.column === column.name ? order.direction : undefined;

                          return (
                            <th
                              key={column.name}
                              aria-sort={
                                sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined
                              }
                              className={numeric ? "num" : undefined}
                              scope="col"
                            >
                              <button onClick={() => sortBy(column.name)} type="button">
                                {column.name}
                                <span className="type-badge">{badgeText(column)}</span>
                                {sorted && <SortIcon direction={sorted} size={12} />}
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows?.rows.map((row, index) => {
                        const key = pageRows.keys?.[index];
                        const classes: string[] = [];

                        if (key !== undefined && selectedKey !== undefined && keyText(key, index) === keyText(selectedKey, index)) {
                          classes.push("selected");
                        }
                        if (highlight !== undefined && key === highlight) classes.push("highlight");

                        return (
                          <tr
                            key={keyText(key, index)}
                            className={classes.join(" ") || undefined}
                            onClick={() => setSelectedKey(key)}
                          >
                            {row.map((cell, cellIndex) => cellOf(cell, columns[cellIndex], key, index))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="grid-foot">
                <span role="status">
                  {pageRows ? rowsText(from, to, pageRows.total, deferredFilter.trim() ? table.rowCount : undefined) : ""}
                </span>
                <span className="spacer" />
                <button className="pill" disabled={page === 0} onClick={() => setPage((now) => now - 1)} type="button">
                  {PREV_LABEL}
                </button>
                <button
                  className="pill"
                  disabled={!pageRows || to >= pageRows.total}
                  onClick={() => setPage((now) => now + 1)}
                  type="button"
                >
                  {NEXT_LABEL}
                </button>
              </div>
              {showConsole && (
                <section aria-label="SQL console" className="console">
                  <label htmlFor="sql">{SQL_HINT}</label>
                  <textarea
                    ref={sqlRef}
                    id="sql"
                    onChange={(event) => setSql(event.target.value)}
                    onKeyDown={(event) => {
                      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                        event.preventDefault();
                        run();
                      }
                    }}
                    rows={3}
                    spellCheck={false}
                    value={sql}
                  />
                  <div className="console-row">
                    <button className="pill primary" disabled={sql.trim() === ""} onClick={run} type="button">
                      {RUN_LABEL}
                    </button>
                    {ran && "result" in ran && <span className="dim" role="status">{ranText(ran.result)}</span>}
                    {ran && "error" in ran && (
                      <span className="alert" role="alert">
                        {ran.error}
                      </span>
                    )}
                  </div>
                  {ran && "result" in ran && ran.result.columns.length > 0 && (
                    <div className="console-out">
                      <table aria-label="Result" className="grid">
                        <thead>
                          <tr>
                            {ran.result.columns.map((name, index) => (
                              // eslint-disable-next-line react/no-array-index-key
                              <th key={`${name}-${index}`} scope="col">
                                {name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {ran.result.rows.slice(0, MAX_CONSOLE_ROWS).map((row, rowIndex) => (
                            // eslint-disable-next-line react/no-array-index-key
                            <tr key={rowIndex}>
                              {row.map((cell, cellIndex) => (
                                // eslint-disable-next-line react/no-array-index-key
                                <td key={cellIndex} className={cell === null ? "null" : isNumeric(cell) ? "num" : undefined}>
                                  {cell === null ? NULL_TEXT : cell instanceof Uint8Array ? blobText(cell) : String(cell)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
              {showSchema && (
                <section aria-label="Schema" className="schema">
                  {db.schema().map((entry) => (
                    <div key={`${entry.kind}-${entry.name}`} className="schema-entry">
                      <h4>
                        {entry.kind} {entry.name}
                      </h4>
                      <pre>{entry.sql}</pre>
                      <button
                        className="pill"
                        onClick={() => {
                          setSql(entry.sql);
                          setShowConsole(true);
                          sqlRef.current?.focus();
                        }}
                        type="button"
                      >
                        {EDIT_IN_CONSOLE_LABEL}
                      </button>
                    </div>
                  ))}
                </section>
              )}
              <footer className="status">
                <span>
                  {source.record.name} · {table.name} · {plural(table.rowCount, "row")}
                </span>
                {modified && <span className="badge">{MODIFIED_TEXT}</span>}
                {notice && (
                  <span className={notice.alert ? "alert" : undefined} role={notice.alert ? "alert" : "status"}>
                    {notice.text}
                  </span>
                )}
                <span className="spacer" />
                {source.record.versions.length > 0 && (
                  <span>
                    {lastVersionText(
                      source.record.versions[source.record.versions.length - 1].address,
                      source.record.versions[source.record.versions.length - 1].at
                    )}
                  </span>
                )}
              </footer>
            </>
          ) : (
            <div className="empty">
              <p>{source && db ? NO_TABLES_TEXT : NO_SOURCE_TEXT}</p>
              {!(source && db) && (
                <div className="buttons">
                  <button className="pill primary" onClick={onAddSources} type="button">
                    <PlusIcon size={16} />
                    Add sources
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default memo(RawViewer);
