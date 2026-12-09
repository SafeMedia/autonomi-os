import { memo } from "react";
import {
  albumsOf,
  type Catalog,
  type CatalogTrack,
  MAX_CATALOG_BYTES,
  parseCatalog,
  playlistTracks,
} from "apps/automusic/catalog";
import { type Collection } from "apps/automusic/CollectionPage";
import { readOnlyLibrary } from "apps/automusic/defaults";
import { shortAddress } from "apps/automusic/format";
import { type HeldEntry } from "apps/automusic/held";
import LinkLoading, { OPENING_PLAYLIST_TEXT } from "apps/automusic/LinkLoading";
import { LINKED_MARK } from "apps/automusic/links";
import { os, resolvedAddress } from "apps/automusic/os";
import { type PlayContext } from "apps/automusic/playState";
import {
  notACatalogText,
  readFailureText,
  tooLargeCatalogText,
} from "apps/automusic/useLoadCatalog";


export const LINKED_PROBLEM_TITLE = "This catalog cannot be shown";
export const LINKED_LINE_TEXT = "Opened from a link: not in your library.";
export const ADD_LINKED_LABEL = "Add to your library…";
export const ADD_LINKED_HELP =
  "Opens Add music with it: Add there puts its songs and playlists in your catalog.";
export const TRY_AGAIN_LABEL = "Try again";

export type LinkedRead =
  | { catalog: Catalog; state: "read" }
  | { state: "failed"; text: string }
  | { state: "reading" };

export const readLinkedCatalog = async (
  address: string
): Promise<LinkedRead> => {
  try {
    const resolved = await resolvedAddress(address);
    const { size } = await os().autonomi.head(resolved);

    if (size > MAX_CATALOG_BYTES) {
      return { state: "failed", text: tooLargeCatalogText(size) };
    }

    const { bytes } = await os().autonomi.download(resolved, {
      maxBytes: MAX_CATALOG_BYTES,
    });
    const parsed = parseCatalog(
      new TextDecoder().decode(new Uint8Array(bytes))
    );

    return "problem" in parsed
      ? { state: "failed", text: notACatalogText(parsed.problem) }
      : { catalog: parsed.catalog, state: "read" };
  } catch (error) {
    return { state: "failed", text: readFailureText(error) };
  }
};

export type LinkedPage = {
  collection: Collection;
  context: PlayContext;
  library: Catalog;
  tracks: CatalogTrack[];
};

export const linkedPageOf = (
  catalog: Catalog,
  address: string,
  title: string | undefined,
  held: readonly HeldEntry[]
): LinkedPage => {
  const id = `linked-${address}`;
  const [only, ...more] = catalog.playlists;
  const listed = new Set(only?.tracks);
  const alone =
    only !== undefined &&
    more.length === 0 &&
    catalog.tracks.every((track) => listed.has(track.id));
  const named = catalog.title ?? title ?? shortAddress(address);
  const library = readOnlyLibrary(
    alone
      ? catalog
      : {
          ...catalog,
          playlists: [
            {
              id,
              title: named,
              tracks: catalog.tracks.map((track) => track.id),
            },
          ],
        },
    LINKED_MARK,
    held
  );
  const [playlist] = library.playlists;
  const albums = albumsOf(library);
  const [album] = albums;

  if (
    albums.length === 1 &&
    (alone ? album.title === playlist.title : only === undefined)
  ) {
    return {
      collection: { album, kind: "album" },
      context: { id, kind: "album" },
      library,
      tracks: album.tracks,
    };
  }

  const tracks = playlistTracks(library, playlist);

  return {
    collection: { kind: "playlist", playlist, tracks },
    context: { id, kind: "playlist" },
    library,
    tracks,
  };
};

type LinkedStartProps = {
  onHome: () => void;
  onTryAgain: () => void;
  read?: LinkedRead;
};

const LinkedStart: FC<LinkedStartProps> = ({ onHome, onTryAgain, read }) => {
  if (read?.state === "failed") {
    return (
      <section aria-label="Catalog" className="empty start">
        <h2>{LINKED_PROBLEM_TITLE}</h2>
        <p role="alert">{read.text}</p>
        <div className="buttons">
          <button className="pill primary" onClick={onTryAgain} type="button">
            {TRY_AGAIN_LABEL}
          </button>
          <button className="pill" onClick={onHome} type="button">
            Home
          </button>
        </div>
      </section>
    );
  }

  return <LinkLoading text={OPENING_PLAYLIST_TEXT} />;
};

export default memo(LinkedStart);
