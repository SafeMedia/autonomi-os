import {
  type KeyboardEvent,
  memo,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type Album,
  type Artist,
  artistIdOf,
  type Catalog,
  type CatalogPlaylist,
  type CatalogTrack,
  type CoverRef,
  totalDuration,
  trackTime,
} from "apps/automusic/catalog";
import Cover, { useCoverUrl } from "apps/automusic/Cover";
import { useCoverColour } from "apps/automusic/coverColour";
import {
  defaultAmong,
  type DefaultMark,
  defaultOf,
  withDefault,
} from "apps/automusic/defaults";
import { formatLength, songCount } from "apps/automusic/format";
import {
  HeartIcon,
  MoreIcon,
  PauseIcon,
  PlayIcon,
  ShuffleIcon,
} from "apps/automusic/icons";
import PickCard from "apps/automusic/PickCard";
import { LIKED_SONGS, type Pick } from "apps/automusic/picks";
import Shelf from "apps/automusic/Shelf";
import { LIKED_COLOUR, pageColour } from "apps/automusic/theme";
import TrackList, {
  type ListActions,
  type MenuPoint,
  menuPoint,
  type TrackPlace,
} from "apps/automusic/TrackList";
import { type View } from "apps/automusic/useViewHistory";


export type Collection =
  | { album: Album; kind: "album" }
  | { artist: Artist; kind: "artist" }
  | { kind: "liked"; tracks: CatalogTrack[] }
  | { kind: "playlist"; playlist: CatalogPlaylist; tracks: CatalogTrack[] };

export const POPULAR_LIMIT = 5;
export const NOTHING_IN_PLAYLIST_TEXT =
  "Nothing in this playlist yet: add songs from their ⋯ menu, or from Search.";
export const NOTHING_LIKED_TEXT =
  "Songs you like show here: press the heart on any song.";
export const NO_SONGS_TEXT = "No songs here.";
export const DESCRIPTION_PLACEHOLDER = "Add a description";

export const titleSize = (title: string): string => {
  if (title.length <= 20) return "size-l";

  return title.length <= 40 ? "size-m" : "size-s";
};

export const popularOf = (
  tracks: readonly CatalogTrack[],
  counts: Readonly<Record<string, number>>
): CatalogTrack[] =>
  [...tracks].sort(
    (a, b) =>
      (counts[b.id] ?? 0) - (counts[a.id] ?? 0) ||
      (trackTime(b) ?? 0) - (trackTime(a) ?? 0)
  );

export const titleOf = (collection: Collection): string => {
  switch (collection.kind) {
    case "album":
      return collection.album.title;
    case "artist":
      return collection.artist.name;
    case "playlist":
      return collection.playlist.title;
    default:
      return LIKED_SONGS;
  }
};

const coverIn = (collection: Collection): CoverRef | undefined => {
  switch (collection.kind) {
    case "album":
      return collection.album.cover;
    case "artist":
      return collection.artist.cover;
    case "playlist":
      return collection.playlist.cover;
    default:
      return undefined;
  }
};

const tracksIn = (collection: Collection): CatalogTrack[] => {
  switch (collection.kind) {
    case "album":
      return collection.album.tracks;
    case "artist":
      return collection.artist.tracks;
    default:
      return collection.tracks;
  }
};

const kindOf = (collection: Collection): string => {
  switch (collection.kind) {
    case "album":
      return "Album";
    case "artist":
      return "Artist";
    default:
      return "Playlist";
  }
};

const defaultOfCollection = (
  collection: Collection
): DefaultMark | undefined => {
  switch (collection.kind) {
    case "album":
      return defaultAmong(collection.album.tracks);
    case "artist":
      return defaultAmong(collection.artist.tracks);
    case "playlist":
      return defaultOf(collection.playlist);
    default:
      return undefined;
  }
};

const emptyTextOf = (collection: Collection): string => {
  switch (collection.kind) {
    case "playlist":
      return NOTHING_IN_PLAYLIST_TEXT;
    case "liked":
      return NOTHING_LIKED_TEXT;
    default:
      return NO_SONGS_TEXT;
  }
};

type EditableProps = {
  className: string;
  label: string;
  multiline?: boolean;
  onSave: (text: string) => void;
  placeholder?: string;
  text: string;
};

const Editable: FC<EditableProps> = ({
  className,
  label,
  multiline = false,
  onSave,
  placeholder = "",
  text,
}) => {
  const [draft, setDraft] = useState<string>();
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const editing = draft !== undefined;

  useEffect(() => {
    if (editing) fieldRef.current?.focus();
  }, [editing]);

  if (draft === undefined) {
    return (
      <button
        aria-label={`${label}: ${text || placeholder}. Click to edit`}
        className={`${className} link-button`}
        onClick={() => setDraft(text)}
        type="button"
      >
        {text || placeholder}
      </button>
    );
  }

  const save = (): void => {
    const clean = draft.trim();

    if (clean !== text && (multiline || clean)) onSave(clean);
    setDraft(undefined);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.stopPropagation();
      setDraft(undefined);
    } else if (event.key === "Enter" && (!multiline || event.ctrlKey)) {
      event.preventDefault();
      save();
    }
  };

  return multiline ? (
    <textarea
      ref={fieldRef}
      aria-label={label}
      className="hero-input"
      onBlur={save}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={onKeyDown}
      rows={2}
      value={draft}
    />
  ) : (
    <input
      ref={fieldRef}
      aria-label={label}
      className={`${className} hero-input`}
      onBlur={save}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={onKeyDown}
      type="text"
      value={draft}
    />
  );
};

type CollectionPageProps = {
  actions: ListActions;
  albums: readonly Album[];
  catalog: Catalog;
  collection: Collection;
  columns: number;
  counts: Readonly<Record<string, number>>;
  go: (view: View) => void;
  isContext: boolean;
  liked: boolean;
  line?: ReactNode;
  nowPlaying?: View;
  onDescribe?: (description: string) => void;
  onLikeAll: (liked: boolean) => void;
  onMenu: (at: MenuPoint) => void;
  onPickMenu: (pick: Pick, event: MouseEvent) => void;
  onPlay: (tracks: readonly CatalogTrack[], index: number) => void;
  onPlayPick: (pick: Pick) => void;
  onRename?: (title: string) => void;
  onToggle: () => void;
  onToggleShuffle: () => void;
  paused: boolean;
  playing: boolean;
  shuffle: boolean;
};

const CollectionPage: FC<CollectionPageProps> = ({
  actions,
  albums,
  catalog,
  collection,
  columns,
  counts,
  go,
  isContext: _isContext,
  liked,
  line,
  nowPlaying,
  onDescribe,
  onLikeAll,
  onMenu,
  onPickMenu,
  onPlay,
  onPlayPick,
  onRename,
  onToggle,
  onToggleShuffle,
  paused,
  playing,
  shuffle,
}) => {
  const [more, setMore] = useState(false);
  const title = titleOf(collection);
  const coverUrl = useCoverUrl(coverIn(collection));
  const coverTone = useCoverColour(coverUrl);
  const tracks = tracksIn(collection);
  const length = totalDuration(tracks);
  const colour =
    collection.kind === "liked"
      ? LIKED_COLOUR
      : (coverTone ?? pageColour(title));
  const popular = useMemo(
    () =>
      collection.kind === "artist"
        ? popularOf(collection.artist.tracks, counts)
        : [],
    [collection, counts]
  );
  const shownPopular = more ? popular : popular.slice(0, POPULAR_LIMIT);
  const appearsIn = useMemo((): CatalogPlaylist[] => {
    if (collection.kind !== "artist") return [];

    const ids = new Set(collection.artist.tracks.map(({ id }) => id));

    return catalog.playlists.filter((playlist) =>
      playlist.tracks.some((id) => ids.has(id))
    );
  }, [catalog.playlists, collection]);
  const moreBy =
    collection.kind === "album"
      ? albums.filter(
          (album) =>
            album.artist === collection.album.artist &&
            album.id !== collection.album.id
        )
      : [];
  const songs = songCount(tracks.length);
  const lengthText = length > 0 ? `, ${formatLength(length)}` : "";
  const playlistPlace =
    collection.kind === "playlist"
      ? (index: number): TrackPlace => ({
          id: collection.playlist.id,
          index,
          kind: "playlist",
        })
      : undefined;
  let hero: React.JSX.Element;
  let meta: React.JSX.Element;

  switch (collection.kind) {
    case "album":
      hero = <Cover cover={collection.album.cover} name={title} />;
      meta = (
        <>
          <button
            className="link-button strong"
            onClick={() =>
              go({ id: artistIdOf(collection.album.artist), kind: "artist" })
            }
            type="button"
          >
            {collection.album.artist}
          </button>
          {collection.album.year !== undefined && (
            <span className="dim">· {collection.album.year}</span>
          )}
          <span className="dim">
            · {songs}
            {lengthText}
          </span>
        </>
      );
      break;
    case "artist":
      hero = <Cover cover={collection.artist.cover} name={title} round />;
      meta = (
        <span className="dim">
          {songs} · {collection.artist.albums.length}{" "}
          {collection.artist.albums.length === 1 ? "album" : "albums"}
        </span>
      );
      break;
    case "playlist":
      hero = (
        <Cover
          cover={collection.playlist.cover}
          covers={tracks.map(({ cover }) => cover)}
          name={title}
        />
      );
      meta = (
        <span className="dim">
          {songs}
          {lengthText}
        </span>
      );
      break;
    default:
      hero = (
        <span aria-hidden="true" className="cover liked">
          <HeartIcon size={80} filled />
        </span>
      );
      meta = (
        <span className="dim">
          {songs}
          {lengthText}
        </span>
      );
  }

  return (
    <>
      <section
        aria-label={`${kindOf(collection)}: ${title}`}
        className={`hero${collection.kind === "artist" ? " artist" : ""}`}
        style={{ "--am-page-colour": colour } as React.CSSProperties}
      >
        {collection.kind === "artist" && coverUrl && (
          <div
            aria-hidden="true"
            className="hero-banner"
            style={{ backgroundImage: `url("${coverUrl}")` }}
          />
        )}
        {hero}
        <div className="hero-words">
          <span className="kind">
            {withDefault(kindOf(collection), defaultOfCollection(collection))}
          </span>
          {onRename ? (
            <Editable
              className={`hero-title ${titleSize(title)}`}
              label="Title"
              onSave={onRename}
              text={title}
            />
          ) : (
            <h1 className={`hero-title ${titleSize(title)}`}>{title}</h1>
          )}
          {collection.kind === "playlist" &&
            (onDescribe ? (
              <Editable
                className="description"
                label="Description"
                onSave={onDescribe}
                placeholder={DESCRIPTION_PLACEHOLDER}
                text={collection.playlist.description ?? ""}
                multiline
              />
            ) : (
              collection.playlist.description && (
                <p className="description">{collection.playlist.description}</p>
              )
            ))}
          <div className="meta">{meta}</div>
          {line && <div className="meta">{line}</div>}
        </div>
      </section>
      <div className="actions">
        <button
          aria-label={playing ? `Pause ${title}` : `Play ${title}`}
          className="play-circle big"
          disabled={tracks.length === 0}
          onClick={onToggle}
          type="button"
        >
          {playing ? <PauseIcon size={24} /> : <PlayIcon size={24} />}
        </button>
        <button
          aria-label={shuffle ? "Shuffle, on" : "Shuffle, off"}
          aria-pressed={shuffle}
          className={`icon-button${shuffle ? " on" : ""}`}
          onClick={onToggleShuffle}
          type="button"
        >
          <ShuffleIcon size={28} />
        </button>
        {collection.kind !== "liked" && tracks.length > 0 && (
          <button
            aria-label={
              liked ? "Remove every song from Liked Songs" : "Save every song to Liked Songs"
            }
            aria-pressed={liked}
            className="icon-button"
            onClick={() => onLikeAll(!liked)}
            type="button"
          >
            <HeartIcon filled={liked} size={28} />
          </button>
        )}
        <button
          aria-label={`More options for ${title}`}
          className="icon-button"
          onClick={(event) => onMenu(menuPoint(event))}
          type="button"
        >
          <MoreIcon size={28} />
        </button>
        {paused && <span className="dim">Paused</span>}
      </div>
      {collection.kind === "artist" ? (
        <>
          <section className="section tight">
            <div className="section-head">
              <h2 className="section-title">Popular</h2>
            </div>
          </section>
          {popular.length > 0 ? (
            <>
              <TrackList
                actions={actions}
                onPlay={(index) => onPlay(popular, index)}
                tracks={shownPopular}
                showAlbum
                showCover
              />
              {popular.length > POPULAR_LIMIT && (
                <div className="section tight">
                  <button
                    className="show-all"
                    onClick={() => setMore((was) => !was)}
                    type="button"
                  >
                    {more ? "Show less" : "Show more"}
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="dim section">{NO_SONGS_TEXT}</p>
          )}
          {collection.artist.albums.length > 0 && (
            <Shelf columns={columns} title="Albums">
              {collection.artist.albums.slice(0, columns * 2).map((album) => (
                <PickCard
                  key={album.id}
                  catalog={catalog}
                  go={go}
                  nowPlaying={nowPlaying}
                  onMenu={onPickMenu}
                  onPlay={onPlayPick}
                  pick={{ album, kind: "album" }}
                />
              ))}
            </Shelf>
          )}
          {appearsIn.length > 0 && (
            <Shelf columns={columns} title="Appears in">
              {appearsIn.slice(0, columns * 2).map((playlist) => (
                <PickCard
                  key={playlist.id}
                  catalog={catalog}
                  go={go}
                  nowPlaying={nowPlaying}
                  onMenu={onPickMenu}
                  onPlay={onPlayPick}
                  pick={{ kind: "playlist", playlist }}
                />
              ))}
            </Shelf>
          )}
        </>
      ) : (
        <>
          {tracks.length > 0 ? (
            <TrackList
              actions={actions}
              numbered={collection.kind === "album"}
              onPlay={(index) => onPlay(tracks, index)}
              placeOf={playlistPlace}
              showAlbum={collection.kind !== "album"}
              showCover={collection.kind !== "album"}
              tracks={tracks}
            />
          ) : (
            <p className="dim section">{emptyTextOf(collection)}</p>
          )}
          {moreBy.length > 0 && collection.kind === "album" && (
            <Shelf columns={columns} title={`More by ${collection.album.artist}`}>
              {moreBy.slice(0, columns).map((album) => (
                <PickCard
                  key={album.id}
                  catalog={catalog}
                  go={go}
                  nowPlaying={nowPlaying}
                  onMenu={onPickMenu}
                  onPlay={onPlayPick}
                  pick={{ album, kind: "album" }}
                />
              ))}
            </Shelf>
          )}
        </>
      )}
    </>
  );
};

export default memo(CollectionPage);
