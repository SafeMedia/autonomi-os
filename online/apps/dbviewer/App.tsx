import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import AddSourcesSheet from "apps/dbviewer/AddSourcesSheet";
import DetailsSheet from "apps/dbviewer/DetailsSheet";
import { type Source } from "apps/dbviewer/openSource";
import { confirmDialog, inOs } from "apps/dbviewer/os";
import RawViewer from "apps/dbviewer/RawViewer";
import SearchPage from "apps/dbviewer/SearchPage";
import { useSettings } from "apps/dbviewer/settings";
import SettingsPage from "apps/dbviewer/SettingsPage";
import {
  canLoadEngine,
  ENGINE_NOT_LOADED_TEXT,
  engineVersion,
} from "apps/dbviewer/sqlite";
import StartPage from "apps/dbviewer/StartPage";
import StyledDBViewer, {
  COMPACT_WIDTH,
  GlobalStyle,
  NARROW_WIDTH,
} from "apps/dbviewer/StyledDBViewer";
import {
  ThemeContext,
  themeOf,
  type ThemeState,
  useSystemTheme,
} from "apps/dbviewer/theme";
import UploadSheet from "apps/dbviewer/UploadSheet";
import useSources from "apps/dbviewer/useSources";
import useViewHistory, { SHEET_KINDS, type View } from "apps/dbviewer/useViewHistory";
import useWidth from "apps/dbviewer/useWidth";


export { NOT_IN_OS_TEXT } from "apps/dbviewer/os";
export const APP_TITLE = "DBViewer";
export const ENGINE_LOADING_TEXT = "Loading SQLite…";
export const engineReadyText = (version: string): string =>
  `SQLite ${version} ready, inside this window.`;

const App: FC = () => {
  const settings = useSettings();
  const systemTheme = useSystemTheme();
  const theme = themeOf(settings.theme, systemTheme);
  const themeState = useMemo<ThemeState>(
    () => ({ setting: settings.theme, theme }),
    [settings.theme, theme]
  );
  const [rootRef, width] = useWidth();
  const narrow = width !== undefined && width < NARROW_WIDTH;
  const compact = width !== undefined && width < COMPACT_WIDTH;
  const sources = useSources();
  const history = useViewHistory();
  const { back, canGoBack, canGoForward, forward, go, replace, view, visited } =
    history;
  const boxRef = useRef<HTMLInputElement>(null);
  const [engine, setEngine] = useState<string>(() =>
    canLoadEngine() ? ENGINE_LOADING_TEXT : ENGINE_NOT_LOADED_TEXT
  );

  useEffect(() => {
    let live = canLoadEngine();

    if (live) {
      engineVersion()
        .then((version) => {
          if (live) setEngine(engineReadyText(version));
        })
        .catch(() => {
          if (live) setEngine(ENGINE_NOT_LOADED_TEXT);
        });
    }

    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      const inField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable === true;

      if (
        event.key === "/" &&
        !inField &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        boxRef.current
      ) {
        event.preventDefault();
        boxRef.current.focus();
        boxRef.current.select();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const showSearch = useCallback(
    (query = "", page = 0): void =>
      go({
        kind: "search",
        ...(page > 0 && { page }),
        ...(query !== "" && { query }),
      }),
    [go]
  );
  const opened = useCallback(
    (_source: Source): void => {
      const under = SHEET_KINDS.has(view.kind) ? visited.at(-2) : view;

      if (under?.kind === "search") {
        if (SHEET_KINDS.has(view.kind)) back();
      } else {
        showSearch();
      }
    },
    [back, showSearch, view, visited]
  );
  const navigate = useCallback(
    (query: string, page: number): void =>
      replace({
        kind: "search",
        ...(page > 0 && { page }),
        ...(query !== "" && { query }),
      }),
    [replace]
  );
  const showRaw = useCallback(
    (source?: Source, table?: string, row?: number): void =>
      go({
        kind: "raw",
        ...(row !== undefined && { row }),
        ...(source && { source: source.record.id }),
        ...(table !== undefined && { table }),
      }),
    [go]
  );
  const showSettings = useCallback((): void => go({ kind: "settings" }), [go]);
  const showStart = useCallback((): void => go({ kind: "start" }), [go]);
  const showDetails = useCallback(
    (source: Source): void => go({ kind: "details", source: source.record.id }),
    [go]
  );
  const showUpload = useCallback(
    (source: Source): void => go({ kind: "upload", source: source.record.id }),
    [go]
  );
  const removeAsked = useCallback(
    (source: Source): void => {
      confirmDialog(`Remove ${source.record.name} from DBViewer? Its file stays in the folder.`)
        .then((agreed) => (agreed ? sources.removeSource(source.record.id) : undefined))
        .then(() => back())
        .catch(() => {
          // empty
        });
    },
    [back, sources]
  );
  const sheetSource =
    view.kind === "details" || view.kind === "upload"
      ? sources.sources.find(({ record }) => record.id === view.source)
      : undefined;
  const showAdd = useCallback((): void => go({ kind: "add" }), [go]);
  const handledLaunch = useRef<string>(undefined);

  useEffect(() => {
    const id = sources.launchOpened;

    if (id && handledLaunch.current !== id) {
      handledLaunch.current = id;
      if (view.kind === "start") showSearch();
    }
  }, [showSearch, sources.launchOpened, view.kind]);

  const shown: View = SHEET_KINDS.has(view.kind) ? (visited.at(-2) ?? { kind: "start" }) : view;
  let page: React.JSX.Element;

  switch (shown.kind) {
    case "search":
      page = (
        <SearchPage
          boxRef={boxRef}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onAddSources={showAdd}
          onBack={back}
          onDetails={showDetails}
          onForward={forward}
          onNavigate={navigate}
          onRaw={showRaw}
          onSettings={showSettings}
          onStart={showStart}
          onUpload={showUpload}
          page={shown.page ?? 0}
          query={shown.query ?? ""}
          settings={settings}
          sources={sources}
        />
      );
      break;
    case "raw":
      page = (
        <RawViewer
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          compact={compact}
          onAddSources={showAdd}
          onBack={back}
          onForward={forward}
          onNavigate={(source, table, row) =>
            replace({
              kind: "raw",
              ...(row !== undefined && { row }),
              source,
              table,
            })
          }
          onSearch={() => showSearch()}
          onSettings={showSettings}
          onStart={showStart}
          onUpload={showUpload}
          sources={sources}
          view={shown}
        />
      );
      break;
    case "settings":
      page = (
        <SettingsPage
          engine={engine}
          onBack={canGoBack ? back : showStart}
          sources={sources}
        />
      );
      break;
    default:
      page = (
        <StartPage
          engine={engine}
          onOpened={opened}
          onSettings={showSettings}
          sources={sources}
        />
      );
  }

  return (
    <ThemeContext.Provider value={themeState}>
      <GlobalStyle />
      <StyledDBViewer
        ref={rootRef}
        className={
          [narrow && "narrow", compact && "compact"].filter(Boolean).join(" ") ||
          undefined
        }
        data-theme={theme}
      >
        {page}
        {view.kind === "add" && inOs() && (
          <AddSourcesSheet onClose={back} onOpened={opened} sources={sources} />
        )}
        {view.kind === "details" && sheetSource && (
          <DetailsSheet
            onClose={back}
            onRaw={(source) => showRaw(source)}
            onRedownload={(source) => {
              back();
              sources.redownload(source.record.id).catch(() => {
                // empty
              });
            }}
            onRemove={removeAsked}
            onUpload={(source) => replace({ kind: "upload", source: source.record.id })}
            source={sheetSource}
          />
        )}
        {view.kind === "upload" && sheetSource && (
          <UploadSheet onClose={back} source={sheetSource} sources={sources} />
        )}
      </StyledDBViewer>
    </ThemeContext.Provider>
  );
};

export default memo(App);
