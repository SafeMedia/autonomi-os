import { memo, useCallback } from "react";
import { getFormattedSize, shortAddress } from "apps/dbviewer/format";
import { BackIcon } from "apps/dbviewer/icons";
import { KIND_NAMES, KINDS_TEXT } from "apps/dbviewer/kinds";
import { confirmDialog } from "apps/dbviewer/os";
import {
  DBVIEWER_THEMES,
  type DBViewerTheme,
  INDEX_CHARACTER_LIMIT,
  INDEX_ROW_LIMITS,
  RESULTS_PER_PAGE,
  setSetting,
  useSettings,
} from "apps/dbviewer/settings";
import { type SourceRecord } from "apps/dbviewer/sources";
import Switch from "apps/dbviewer/Switch";
import { type SourcesHandle } from "apps/dbviewer/useSources";


export const SETTINGS_TITLE = "Settings";
export const BACK_LABEL = "Back";
export const FOLDER_SECTION = "Folder";
export const NO_FOLDER_TEXT = "No folder yet.";
export const CHANGE_FOLDER_LABEL = "Change…";
export const FOLDER_NOTE = "The databases you download, and your edits, go here.";
export const SOURCES_SECTION = "Sources";
export const NO_SOURCES_TEXT = "No sources recorded yet.";
export const REMOVE_LABEL = "Remove";
export const REMOVE_AND_DELETE_LABEL = "Remove and delete the file";
export const SEARCH_SECTION = "Search";
export const RESULTS_PER_PAGE_LABEL = "Results a page";
export const PREFIX_LABEL = "Match the last word as a prefix while typing";
export const PREFIX_HELP = "“lis” finds Lisbon.";
export const ROWS_PER_TABLE_LABEL = "Rows of each table in the search index";
export const ALL_ROWS_LABEL = "All";
export const INDEX_NOTE = `Larger sources are searched only in part; their cards say so. The index holds up to ${(INDEX_CHARACTER_LIMIT / 1024 ** 2).toFixed(0)} M characters in all. A change applies to sources opened from now on.`;
export const APPEARANCE_SECTION = "Appearance";
export const THEME_LABELS: Readonly<Record<DBViewerTheme, string>> = {
  dark: "Dark",
  light: "Light",
  system: "System",
};
export const DATA_SECTION = "Data";
export const RECENT_LABEL = "Recent searches";
export const NO_RECENT_TEXT = "No searches yet.";
export const CLEAR_LABEL = "Clear";
export const ABOUT_SECTION = "About";
export const ABOUT_LINE =
  "Reads, searches and edits database files stored on the Autonomi network";
export const LIBRARIES_TEXT =
  "SQLite runs inside the window through sql.js (MIT; SQLite is public domain); XLSX is read and written with SheetJS (Apache-2.0).";
export const removeText = (record: SourceRecord): string =>
  `Remove ${record.name} from DBViewer? Its file stays in the folder.`;
export const removeAndDeleteText = (record: SourceRecord): string =>
  `Remove ${record.name} and delete ${record.file} from the folder? This cannot be undone.`;

type SettingsPageProps = {
  engine: string;
  onBack: () => void;
  sources: SourcesHandle;
};

const SettingsPage: FC<SettingsPageProps> = ({ engine, onBack, sources }) => {
  const settings = useSettings();
  const { chooseFolder, clearRecent, folder, folderProblem, index, removeSource } = sources;

  const remove = useCallback(
    (record: SourceRecord, deleteFile: boolean): void => {
      confirmDialog(deleteFile ? removeAndDeleteText(record) : removeText(record))
        .then((agreed) => (agreed ? removeSource(record.id, deleteFile) : undefined))
        .catch(() => {
          // empty
        });
    },
    [removeSource]
  );

  return (
    <div className="settings">
      <header className="raw-head">
        <button className="pill" onClick={onBack} type="button">
          <BackIcon size={16} />
          {BACK_LABEL}
        </button>
        <h1 className="settings-title">{SETTINGS_TITLE}</h1>
      </header>
      <div className="settings-body">
        <section aria-labelledby="settings-folder" className="settings-section">
          <h2 id="settings-folder">{FOLDER_SECTION}</h2>
          <div className="setting-row">
            <span className="setting-value">{folder?.folder ?? NO_FOLDER_TEXT}</span>
            <button
              className="pill"
              onClick={() => {
                chooseFolder().catch(() => {
                  // empty
                });
              }}
              type="button"
            >
              {CHANGE_FOLDER_LABEL}
            </button>
          </div>
          <p className="dim">{FOLDER_NOTE}</p>
          {folderProblem && <p role="alert">{folderProblem}</p>}
        </section>

        <section aria-labelledby="settings-sources" className="settings-section">
          <h2 id="settings-sources">{SOURCES_SECTION}</h2>
          {index.sources.length === 0 ? (
            <p className="dim">{NO_SOURCES_TEXT}</p>
          ) : (
            <ul className="source-list">
              {index.sources.map((record) => (
                <li key={record.id} className="source-row">
                  <div className="source-words">
                    <strong>{record.name}</strong>
                    <span className="dim">
                      {KIND_NAMES[record.kind]}
                      {record.size === undefined ? "" : ` · ${getFormattedSize(record.size)}`}
                      {` · ${record.file}`}
                      {record.address ? ` · ${shortAddress(record.address)}` : ""}
                      {record.versions.length > 0
                        ? ` · ${record.versions.length} version${record.versions.length === 1 ? "" : "s"} uploaded`
                        : ""}
                    </span>
                  </div>
                  <div className="card-actions">
                    <button className="pill" onClick={() => remove(record, false)} type="button">
                      {REMOVE_LABEL}
                    </button>
                    <button
                      className="pill danger"
                      disabled={!folder}
                      onClick={() => remove(record, true)}
                      type="button"
                    >
                      {REMOVE_AND_DELETE_LABEL}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="settings-search" className="settings-section">
          <h2 id="settings-search">{SEARCH_SECTION}</h2>
          <label className="setting-row">
            <span>{RESULTS_PER_PAGE_LABEL}</span>
            <select
              className="select"
              onChange={(event) => setSetting("resultsPerPage", Number(event.target.value))}
              value={settings.resultsPerPage}
            >
              {RESULTS_PER_PAGE.map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
          </label>
          <Switch
            checked={settings.prefixMatch}
            help={PREFIX_HELP}
            label={PREFIX_LABEL}
            onChange={(on) => setSetting("prefixMatch", on)}
          />
          <label className="setting-row">
            <span>{ROWS_PER_TABLE_LABEL}</span>
            <select
              className="select"
              onChange={(event) => setSetting("indexRowsPerTable", Number(event.target.value))}
              value={settings.indexRowsPerTable}
            >
              {INDEX_ROW_LIMITS.map((limit) => (
                <option key={limit} value={limit}>
                  {limit === 0 ? ALL_ROWS_LABEL : limit.toLocaleString()}
                </option>
              ))}
            </select>
          </label>
          <p className="dim">{INDEX_NOTE}</p>
        </section>

        <section aria-labelledby="settings-appearance" className="settings-section">
          <h2 id="settings-appearance">{APPEARANCE_SECTION}</h2>
          <div className="radio-row" role="radiogroup">
            {DBVIEWER_THEMES.map((theme) => (
              <label key={theme} className="radio">
                <input
                  checked={settings.theme === theme}
                  name="theme"
                  onChange={() => setSetting("theme", theme)}
                  type="radio"
                  value={theme}
                />
                {THEME_LABELS[theme]}
              </label>
            ))}
          </div>
        </section>

        <section aria-labelledby="settings-data" className="settings-section">
          <h2 id="settings-data">{DATA_SECTION}</h2>
          <div className="setting-row">
            <span>{RECENT_LABEL}</span>
            <button
              className="pill"
              disabled={index.recent.length === 0}
              onClick={clearRecent}
              type="button"
            >
              {CLEAR_LABEL}
            </button>
          </div>
          {index.recent.length === 0 ? (
            <p className="dim">{NO_RECENT_TEXT}</p>
          ) : (
            <p className="dim">{index.recent.join(" · ")}</p>
          )}
        </section>

        <section aria-labelledby="settings-about" className="settings-section">
          <h2 id="settings-about">{ABOUT_SECTION}</h2>
          <p>
            <strong>DBViewer</strong> — {ABOUT_LINE}.
          </p>
          <p className="dim">{engine}</p>
          <p className="dim">{LIBRARIES_TEXT}</p>
          <p className="dim">Opens {KINDS_TEXT}</p>
        </section>
      </div>
    </div>
  );
};

export default memo(SettingsPage);
