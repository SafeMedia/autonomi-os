import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  type Catalog,
  type CatalogVideo,
  searchVideos,
  type SortOrder,
  sortVideos,
  tagsOf,
} from "apps/autotube/catalog";
import { MAX_TAG_CHIPS } from "apps/autotube/functions";
import OpenCatalog from "apps/autotube/OpenCatalog";
import { type CatalogHandle } from "apps/autotube/useCatalog";
import VideoCard from "apps/autotube/VideoCard";


const NONE: { progress: number; video: CatalogVideo }[] = [];

export const CARDS_AT_ONCE = 60;
const SKELETON_CARDS = 8;
export const ADDED_RING_MS = 1600;

export const columnsFor = (width?: number): number => {
  if (width === undefined) return 3;
  if (width < 460) return 1;
  if (width < 720) return 2;

  return width < 980 ? 3 : 4;
};

export const NO_VIDEOS_TEXT = "No videos yet";
export const NO_VIDEOS_HELP =
  "Add videos stored on Autonomi, or upload one of yours, and they show here.";
export const nothingMatchesText = (search: string): string =>
  `Nothing matches “${search.trim()}”`;
export const PROBLEM_TITLE = "This catalog cannot be shown";
export const NO_CATALOG_TITLE = "Open a catalog";
export const NO_CATALOG_HELP =
  "AutoTube shows the videos a catalog lists, a JSON file of the OS. With no folder of its own, it opens only the files you choose: open yours, or make a new one in Settings.";
export const NO_FOLDER_CATALOG_HELP =
  "AutoTube shows the videos a catalog lists, a JSON file of the OS: the one in its folder could not be opened (why is said below). Open another, or make a new one in Settings.";
export const FOLDER_TITLE =
  "AutoTube keeps its catalog and your videos in a folder of the OS.";
export const FOLDER_HELP =
  "Choose one, Videos for instance: AutoTube opens its catalog there each time, with no click, and plays the videos you keep there. You can change it in the App Store.";
export const CHOOSE_FOLDER_LABEL = "Choose folder";
export const CATALOGS_LABEL = "Catalogs";
export const lastCatalogText = (name: string): string => `Opened last: ${name}`;
export const OWN_FOLDER_TEXT =
  "Your own videos and playlists are kept in a folder of the OS: choose one (Videos, for instance), and AutoTube opens them there each time.";
export const OWN_CATALOG_TEXT =
  "Your own videos and playlists are kept in a catalog, a JSON file of the OS: open yours, or make a new one in Settings.";
export const OWN_FOLDER_CATALOG_TEXT =
  "The catalog in AutoTube's folder could not be opened (why is said below): open another, or make a new one in Settings.";

export const CatalogProblem: FC<{
  actions: readonly [label: string, onClick: () => void][];
  note?: boolean;
  problem: string;
}> = ({ actions, note = false, problem }) => (
  <section aria-label="Catalog" className={note ? "home-note" : "empty"}>
    <h2 className="section-title">{PROBLEM_TITLE}</h2>
    <p role="alert">{problem}</p>
    <div className="actions">
      {actions.map(([label, onClick], index) => (
        <button
          key={label}
          className={index === 0 ? "pill primary" : "pill"}
          onClick={onClick}
          type="button"
        >
          {label}
        </button>
      ))}
    </div>
  </section>
);

type HomeProps = {
  added?: { id: string; key: number };
  catalog?: Catalog;
  contentWidth?: number;
  continueWatching?: { progress: number; video: CatalogVideo }[];
  hasFolder?: boolean;
  initialCount?: number;
  lastName?: string;
  lastOutsideFolder?: string;
  loading: boolean;
  now: number;
  onCatalogs: () => void;
  onChooseFolder?: () => void;
  onClearSearch: () => void;
  onCount?: (count: number) => void;
  onImport: () => void;
  onOpen: (video: CatalogVideo) => void;
  onOpenCatalog: () => void;
  onReload: () => void;
  onSettings: () => void;
  onTag: (tag?: string) => void;
  opened: boolean;
  openProblem?: string;
  openSaved: CatalogHandle["openSaved"];
  problem?: string;
  saveNew: CatalogHandle["saveNew"];
  search: string;
  sort: SortOrder;
  tag?: string;
  withDefaults?: boolean;
};

const cardsFor = (at: number): number =>
  Math.ceil((at + 1) / CARDS_AT_ONCE) * CARDS_AT_ONCE;

const whenSeen = (element: Element, seen: () => void): (() => void) => {
  const observer = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) seen();
  });

  observer.observe(element);

  return () => observer.disconnect();
};

const SkeletonGrid: FC<{ columns: number }> = ({ columns }) => (
  <ul
    aria-busy="true"
    aria-label="Loading videos"
    className="grid"
    style={{ "--columns": columns } as React.CSSProperties}
  >
    {Array.from({ length: SKELETON_CARDS }, (_, index) => (
      <li key={index} aria-hidden="true" className="card skeleton">
        <div className="thumb" />
        <div className="line" />
        <div className="line short" />
      </li>
    ))}
  </ul>
);

const Home: FC<HomeProps> = ({
  added,
  catalog,
  contentWidth,
  continueWatching = NONE,
  hasFolder = false,
  initialCount = CARDS_AT_ONCE,
  lastName,
  lastOutsideFolder,
  loading,
  now,
  onCatalogs,
  onChooseFolder,
  onClearSearch,
  onCount,
  onImport,
  onOpen,
  onOpenCatalog,
  onReload,
  onSettings,
  onTag,
  opened,
  openProblem,
  openSaved,
  problem,
  saveNew,
  search,
  sort,
  tag,
  withDefaults = false,
}) => {
  const columns = columnsFor(contentWidth);
  const videos = catalog?.videos;
  const tags = useMemo(
    () => tagsOf(videos ?? []).slice(0, MAX_TAG_CHIPS),
    [videos]
  );
  const shownVideos = useMemo(
    () =>
      sortVideos(
        searchVideos(
          tag
            ? (videos ?? []).filter(({ tags: its }) => its.includes(tag))
            : (videos ?? []),
          search
        ),
        sort
      ),
    [search, sort, tag, videos]
  );
  const [count, setCount] = useState(initialCount);
  const filterRef = useRef(`${search}\n${sort}\n${tag ?? ""}`);
  const [ringed, setRinged] = useState<string>();
  const moreRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLUListElement>(null);
  const hasMore = shownVideos.length > count;

  useEffect(() => {
    const filter = `${search}\n${sort}\n${tag ?? ""}`;

    if (filter === filterRef.current) return;

    filterRef.current = filter;
    setCount(CARDS_AT_ONCE);
  }, [search, sort, tag]);

  useEffect(() => onCount?.(count), [count, onCount]);

  useEffect(() => {
    const at = added ? shownVideos.findIndex(({ id }) => id === added.id) : -1;

    if (at >= CARDS_AT_ONCE) setCount((shown) => Math.max(shown, cardsFor(at)));
    setRinged(added?.id);

    const timer = added
      ? window.setTimeout(() => setRinged(undefined), ADDED_RING_MS)
      : undefined;

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [added]);

  useEffect(() => {
    const card = [
      ...(gridRef.current?.querySelectorAll<HTMLElement>("[data-video]") ?? []),
    ].find((element) => element.dataset.video === ringed);

    card?.scrollIntoView?.({ block: "nearest" });
    card?.focus({ preventScroll: true });
  }, [  count, ringed]);

  useEffect(() => {
    const end = moreRef.current;

    return hasMore && end && typeof IntersectionObserver === "function"
      ? whenSeen(end, () => setCount((current) => current + CARDS_AT_ONCE))
      : undefined;
  }, [hasMore]);

  let ownNote: React.JSX.Element | undefined;

  if (!opened && !loading && onChooseFolder) {
    ownNote = (
      <section
        aria-label="Folder"
        className={withDefaults ? "home-note" : "empty"}
      >
        {withDefaults ? (
          <p>{OWN_FOLDER_TEXT}</p>
        ) : (
          <>
            <h2 className="section-title">{FOLDER_TITLE}</h2>
            <p>{FOLDER_HELP}</p>
          </>
        )}
        { }
        {lastOutsideFolder && <p>{lastCatalogText(lastOutsideFolder)}</p>}
        <div className="actions">
          <button
            className="pill primary"
            onClick={onChooseFolder}
            type="button"
          >
            {CHOOSE_FOLDER_LABEL}
          </button>
          <OpenCatalog
            onOpenFile={onOpenCatalog}
            openSaved={openSaved}
            saveNew={saveNew}
          />
        </div>
        {openProblem && <p role="alert">{openProblem}</p>}
      </section>
    );
  } else if (!opened && !loading) {
    ownNote = (
      <section
        aria-label="Catalog"
        className={withDefaults ? "home-note" : "empty"}
      >
        {withDefaults ? (
          <p>{hasFolder ? OWN_FOLDER_CATALOG_TEXT : OWN_CATALOG_TEXT}</p>
        ) : (
          <>
            <h2 className="section-title">{NO_CATALOG_TITLE}</h2>
            <p>{hasFolder ? NO_FOLDER_CATALOG_HELP : NO_CATALOG_HELP}</p>
          </>
        )}
        {lastName && <p>{lastCatalogText(lastName)}</p>}
        <div className="actions">
          <OpenCatalog
            onOpenFile={onOpenCatalog}
            openSaved={openSaved}
            saveNew={saveNew}
            primary
          />
          <button className="pill" onClick={onCatalogs} type="button">
            {CATALOGS_LABEL}
          </button>
          <button className="pill" onClick={onSettings} type="button">
            Settings
          </button>
        </div>
        {openProblem && <p role="alert">{openProblem}</p>}
      </section>
    );
  } else if (problem) {
    ownNote = (
      <CatalogProblem
        actions={[
          ["Reload", onReload],
          ["Settings", onSettings],
        ]}
        note={withDefaults}
        problem={problem}
      />
    );
  }

  if (ownNote && !withDefaults) return ownNote;

  if (!catalog) {
    return <SkeletonGrid columns={columns} />;
  }

  if (catalog.videos.length === 0) {
    return (
      <>
        {ownNote}
        <section aria-label="No videos" className="empty">
          <h2 className="section-title">{NO_VIDEOS_TEXT}</h2>
          <p>{NO_VIDEOS_HELP}</p>
          <button className="pill primary" onClick={onImport} type="button">
            Import
          </button>
        </section>
      </>
    );
  }

  return (
    <div aria-busy={loading || undefined} className="home">
      {ownNote}
      {continueWatching.length > 0 && !search && !tag && (
        <section aria-label="Continue watching" className="row">
          <h2 className="section-title">Continue watching</h2>
          <ul className="shelf">
            {continueWatching.map(({ progress, video }) => (
              <VideoCard
                key={video.id}
                now={now}
                onOpen={onOpen}
                progress={progress}
                video={video}
              />
            ))}
          </ul>
        </section>
      )}
      {tags.length > 0 && (
        <div aria-label="Tags" className="tags" role="toolbar">
          <button
            aria-pressed={!tag}
            className="chip"
            onClick={() => onTag()}
            type="button"
          >
            All
          </button>
          {tags.map(({ tag: name }) => (
            <button
              key={name}
              aria-pressed={tag === name}
              className="chip"
              onClick={() => onTag(tag === name ? undefined : name)}
              type="button"
            >
              {name}
            </button>
          ))}
        </div>
      )}
      {shownVideos.length === 0 ? (
        <section aria-label="No results" className="empty">
          <h2 className="section-title">
            {search.trim()
              ? nothingMatchesText(search)
              : `No videos are tagged “${tag ?? ""}”`}
          </h2>
          <button
            className="pill"
            onClick={search.trim() ? onClearSearch : () => onTag()}
            type="button"
          >
            {search.trim() ? "Clear search" : "Show all"}
          </button>
        </section>
      ) : (
        <>
          <ul
            ref={gridRef}
            aria-label="Videos"
            className="grid"
            style={{ "--columns": columns } as React.CSSProperties}
          >
            {shownVideos.slice(0, count).map((video) => (
              <VideoCard
                key={video.id}
                added={video.id === ringed}
                now={now}
                onOpen={onOpen}
                video={video}
              />
            ))}
          </ul>
          {hasMore && (
            <div ref={moreRef} className="more">
              <button
                className="pill"
                onClick={() => setCount((current) => current + CARDS_AT_ONCE)}
                type="button"
              >
                Show more
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default memo(Home);
