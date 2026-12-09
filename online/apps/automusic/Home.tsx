import { memo, type MouseEvent, type ReactNode } from "react";
import { type Album, type Artist, type Catalog } from "apps/automusic/catalog";
import Cover from "apps/automusic/Cover";
import {
  defaultAmong,
  type DefaultMark,
  defaultOf,
} from "apps/automusic/defaults";
import { HeartIcon, NoteIcon, PlayIcon } from "apps/automusic/icons";
import PickCard from "apps/automusic/PickCard";
import {
  coverOf,
  coversOf,
  isPickPlaying,
  keyOf,
  nameOf,
  type Pick,
  resolvePick,
  viewOf,
} from "apps/automusic/picks";
import { type RecentItem } from "apps/automusic/playState";
import Shelf from "apps/automusic/Shelf";
import { type LibraryFilter } from "apps/automusic/Sidebar";
import { type View } from "apps/automusic/useViewHistory";


export const EMPTY_TITLE = "Your library is empty";
export const EMPTY_TEXT =
  "Add music from the Music folder, this computer or another catalog, or open a catalog a friend shared by its Autonomi address.";
export const LOAD_ADDRESS_LABEL = "Load a catalog by address";
export const MAX_QUICK_PICKS = 6;
export const SHELF_LIMIT = 10;

export const greetingFor = (hour: number): string => {
  if (hour < 12) return "Good morning";

  return hour < 18 ? "Good afternoon" : "Good evening";
};

export const quickPicksOf = (
  recent: readonly RecentItem[],
  albums: readonly Album[],
  artists: readonly Artist[],
  catalog: Catalog
): Pick[] => {
  const picks: Pick[] = [];
  const seen = new Set<string>();
  const add = (pick: Pick): void => {
    const key = keyOf(pick);

    if (!seen.has(key) && picks.length < MAX_QUICK_PICKS) {
      seen.add(key);
      picks.push(pick);
    }
  };

  if (catalog.liked.length > 0) add({ kind: "liked" });
  recent.forEach((item) => {
    const pick = resolvePick(item, albums, artists, catalog);

    if (pick) add(pick);
  });

  return picks;
};

type HomeProps = {
  albums: readonly Album[];
  artists: readonly Artist[];
  catalog: Catalog;
  columns: number;
  defaults: readonly DefaultMark[];
  go: (view: View) => void;
  hour: number;
  notice?: ReactNode;
  nowPlaying?: View;
  onAddMusic: () => void;
  onHide: (mark: DefaultMark) => void;
  onMenu: (pick: Pick, event: MouseEvent) => void;
  onPlay: (pick: Pick) => void;
  onShowAll: (filter: LibraryFilter) => void;
  openCatalog: ReactNode;
  recent: readonly RecentItem[];
  shelf?: string;
};

const Home: FC<HomeProps> = ({
  albums,
  artists,
  catalog,
  columns,
  defaults,
  go,
  hour,
  notice,
  nowPlaying,
  onAddMusic,
  onHide,
  onMenu,
  onPlay,
  onShowAll,
  openCatalog,
  recent,
  shelf,
}) => {
  const picks = quickPicksOf(recent, albums, artists, catalog);
  const seen = new Set<string>();
  const recentPicks = recent
    .map((item) => resolvePick(item, albums, artists, catalog))
    .filter((pick): pick is Pick => {
      if (!pick || seen.has(keyOf(pick))) return false;

      seen.add(keyOf(pick));

      return true;
    })
    .slice(0, SHELF_LIMIT);
  const empty = catalog.tracks.length === 0;
  const defaultShelves = defaults
    .map((mark) => ({
      mark,
      picks: [
        ...catalog.playlists
          .filter((playlist) => defaultOf(playlist)?.id === mark.id)
          .map((playlist): Pick => ({ kind: "playlist", playlist })),
        ...albums
          .filter((album) => defaultAmong(album.tracks)?.id === mark.id)
          .map((album): Pick => ({ album, kind: "album" })),
      ],
    }))
    .filter(({ picks: shelfPicks }) => shelfPicks.length > 0);
  const cards = (list: readonly Pick[]): React.JSX.Element[] =>
    list.slice(0, columns).map((pick) => (
      <PickCard
        key={keyOf(pick)}
        catalog={catalog}
        go={go}
        nowPlaying={nowPlaying}
        onMenu={onMenu}
        onPlay={onPlay}
        pick={pick}
      />
    ));
  const showAll = (
    count: number,
    filter: LibraryFilter
  ): (() => void) | undefined =>
    count > columns ? () => onShowAll(filter) : undefined;

  return (
    <>
      <section className="header">
        <h1 className="greeting">{greetingFor(hour)}</h1>
        {picks.length > 0 && (
          <div className="quick-picks">
            {picks.map((pick) => (
              <div
                key={keyOf(pick)}
                className={`quick-pick${isPickPlaying(pick, nowPlaying) ? " playing" : ""}`}
                onContextMenu={(event) => {
                  event.preventDefault();
                  onMenu(pick, event);
                }}
              >
                <button
                  aria-label={nameOf(pick)}
                  className="quick-open"
                  onClick={() => go(viewOf(pick))}
                  type="button"
                >
                  {pick.kind === "liked" ? (
                    <span aria-hidden="true" className="cover liked">
                      <HeartIcon size={24} filled />
                    </span>
                  ) : (
                    <Cover
                      cover={coverOf(pick)}
                      covers={coversOf(pick, catalog)}
                      name={nameOf(pick)}
                      size={64}
                    />
                  )}
                  <span className="quick-name">{nameOf(pick)}</span>
                </button>
                <span className="quick-play">
                  <button
                    aria-label={`Play ${nameOf(pick)}`}
                    className="play-circle"
                    onClick={() => onPlay(pick)}
                    type="button"
                  >
                    <PlayIcon size={20} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
      {notice}
      {empty ? (
        <div className="empty">
          <NoteIcon size={48} />
          <h2>{EMPTY_TITLE}</h2>
          <p>{EMPTY_TEXT}</p>
          <div className="buttons">
            <button className="pill primary" onClick={onAddMusic} type="button">
              Add music
            </button>
            {openCatalog}
          </div>
        </div>
      ) : (
        <>
          {recentPicks.length > 0 && (
            <Shelf columns={columns} title="Recently played">
              {cards(recentPicks)}
            </Shelf>
          )}
          {defaultShelves.map(({ mark, picks: shelfPicks }) => (
            <Shelf
              key={mark.id}
              actions={
                <button
                  aria-label={`Hide ${mark.title}`}
                  className="show-all"
                  onClick={() => onHide(mark)}
                  type="button"
                >
                  Hide
                </button>
              }
              columns={columns}
              scrolledTo={mark.id === shelf}
              title={mark.title}
            >
              {cards(shelfPicks)}
            </Shelf>
          ))}
          {albums.length > 0 && (
            <Shelf
              columns={columns}
              onShowAll={showAll(albums.length, "albums")}
              title="Albums"
            >
              {cards(albums.map((album) => ({ album, kind: "album" })))}
            </Shelf>
          )}
          {artists.length > 0 && (
            <Shelf
              columns={columns}
              onShowAll={showAll(artists.length, "artists")}
              title="Artists"
            >
              {cards(artists.map((artist) => ({ artist, kind: "artist" })))}
            </Shelf>
          )}
          {catalog.playlists.length > 0 && (
            <Shelf
              columns={columns}
              onShowAll={showAll(catalog.playlists.length, "playlists")}
              title="Playlists"
            >
              {cards(
                catalog.playlists.map((playlist) => ({
                  kind: "playlist",
                  playlist,
                }))
              )}
            </Shelf>
          )}
        </>
      )}
    </>
  );
};

export default memo(Home);
