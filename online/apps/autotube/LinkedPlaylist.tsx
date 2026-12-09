import { memo, useContext, useMemo } from "react";
import {
  type AutoThumbnailAsks,
  AutoThumbnailsContext,
} from "apps/autotube/autoThumbnailsContext";
import {
  type Catalog,
  type CatalogPlaylist,
  type CatalogVideo,
  MAX_CATALOG_BYTES,
} from "apps/autotube/catalog";
import { shortAddress } from "apps/autotube/format";
import { CatalogProblem } from "apps/autotube/Home";
import {
  findFailureText,
  FINDING_CATALOG_TEXT,
} from "apps/autotube/ImportSheet";
import { LibraryContext } from "apps/autotube/libraryContext";
import PlaylistPage from "apps/autotube/PlaylistPage";
import {
  downloadCatalog,
  DOWNLOADING_TEXT,
  headCatalog,
  tooLargeText,
} from "apps/autotube/useLoadCatalog";


export const NOT_IN_LIBRARY_TEXT = "Opened from a link: not in your library.";
export const IMPORT_LABEL = "Import…";
export const IMPORT_HELP =
  "Opens Import with its catalog: Add there adds its videos and playlists to your catalog.";
export const TRY_AGAIN_LABEL = "Try again";

export type LinkedRead =
  | { catalog: Catalog; state: "read" }
  | { state: "failed"; text: string }
  | { state: "reading"; text: string };

export const readLinkedCatalog = async (
  address: string,
  onStep: (text: string) => void
): Promise<LinkedRead> => {
  onStep(FINDING_CATALOG_TEXT);

  try {
    const { address: at, size } = await headCatalog(address);

    if (size > MAX_CATALOG_BYTES) {
      return { state: "failed", text: tooLargeText(size) };
    }

    onStep(DOWNLOADING_TEXT);

    const read = await downloadCatalog(at);

    return "problem" in read
      ? { state: "failed", text: read.problem }
      : { catalog: read.catalog, state: "read" };
  } catch (error) {
    return { state: "failed", text: findFailureText(error) };
  }
};

export const onlyPlaylistOf = (
  catalog: Catalog
): CatalogPlaylist | undefined => {
  const only =
    catalog.playlists.length === 1 ? catalog.playlists.at(0) : undefined;
  const listed = new Set(only?.videos);

  return only && catalog.videos.every(({ id }) => listed.has(id))
    ? only
    : undefined;
};

export const linkedPlaylistOf = (
  catalog: Catalog,
  address: string,
  title?: string
): CatalogPlaylist =>
  onlyPlaylistOf(catalog) ?? {
    id: "p-linked",
    tags: [],
    title: catalog.title ?? title ?? shortAddress(address),
    videos: catalog.videos.map(({ id }) => id),
  };

const NOTHING = (): void => {
  // empty
};

const NO_FRAMES: AutoThumbnailAsks["frames"] = { want: () => NOTHING };

export const LinkedScope: FC = ({ children }) => {
  const auto = useContext(AutoThumbnailsContext);
  const asks = useMemo(
    () => auto && { frames: NO_FRAMES, pictures: auto.pictures },
    [auto]
  );

  return (
    <LibraryContext.Provider value={undefined}>
      <AutoThumbnailsContext.Provider value={asks}>
        {children}
      </AutoThumbnailsContext.Provider>
    </LibraryContext.Provider>
  );
};

type LinkedPlaylistProps = {
  address: string;
  now: number;
  onHome: () => void;
  onImport: () => void;
  onPlay: (video: CatalogVideo, at: number, queue?: string[]) => void;
  onRetry: () => void;
  onTag: (tag: string) => void;
  read?: LinkedRead;
  title?: string;
};

const LinkedPlaylist: FC<LinkedPlaylistProps> = ({
  address,
  now,
  onHome,
  onImport,
  onPlay,
  onRetry,
  onTag,
  read,
  title,
}) => {
  if (read?.state === "read") {
    return (
      <LinkedScope>
        <PlaylistPage
          catalog={read.catalog}
          line={
            <p className="catalog-line">
              <span>{NOT_IN_LIBRARY_TEXT}</span>
              <button
                className="text-button"
                onClick={onImport}
                title={IMPORT_HELP}
                type="button"
              >
                {IMPORT_LABEL}
              </button>
            </p>
          }
          now={now}
          onPlay={onPlay}
          onTag={onTag}
          playlist={linkedPlaylistOf(read.catalog, address, title)}
        />
      </LinkedScope>
    );
  }

  if (read?.state === "failed") {
    return (
      <CatalogProblem
        actions={[
          [TRY_AGAIN_LABEL, onRetry],
          ["Home", onHome],
        ]}
        problem={read.text}
      />
    );
  }

  const heading = title ?? shortAddress(address);

  return (
    <section aria-busy="true" aria-label={heading} className="empty">
      <h2 className="section-title">{heading}</h2>
      <p role="status">{read?.text ?? FINDING_CATALOG_TEXT}</p>
    </section>
  );
};

export default memo(LinkedPlaylist);
