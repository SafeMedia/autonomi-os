import { memo, useEffect, useId, useRef, useState } from "react";
import {
  addToPlaylist,
  type Catalog,
  type CatalogVideo,
  cleanText,
  MAX_TITLE_LENGTH,
  newPlaylistId,
  type SavedCatalog,
  upsertPlaylist,
} from "apps/autotube/catalog";
import { withOwnEntry } from "apps/autotube/library";


export const NEW_PLAYLIST_TEXT = "New playlist…";
export const addedText = (title: string): string => `Added to ${title}.`;

type AddToPlaylistProps = {
  catalog?: Catalog;
  change: (change: (current: Catalog) => Catalog) => Promise<SavedCatalog>;
  unlisted?: CatalogVideo;
  videoId: string;
};

const AddToPlaylist: FC<AddToPlaylistProps> = ({
  catalog,
  change,
  unlisted,
  videoId,
}) => {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [said, setSaid] = useState<string>();
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const playlists = catalog?.playlists ?? [];
  const write = async (
    changeOf: (current: Catalog, id: string) => Catalog,
    name: string
  ): Promise<void> => {
    setBusy(true);

    const saved = await change((current) => {
      if (!unlisted) return changeOf(current, videoId);

      const own = withOwnEntry(current, unlisted);

      return changeOf(own.catalog, own.id);
    });

    setBusy(false);
    setSaid("problem" in saved ? saved.problem : addedText(name));
  };
  const create = (): void => {
    const name = cleanText(title, MAX_TITLE_LENGTH);

    if (!name) return;

    const id = newPlaylistId();

    setCreating(false);
    setTitle("");
    write(
      (current, listedId) =>
        addToPlaylist(
          upsertPlaylist(current, {
            addedAt: new Date().toISOString(),
            id,
            tags: [],
            title: name,
            videos: [],
          }),
          id,
          listedId
        ),
      name
    );
  };

  useEffect(() => {
    if (creating) titleRef.current?.focus();
  }, [creating]);

  return (
    <div className="add-to-playlist">
      <button
        aria-controls={open ? panelId : undefined}
        aria-expanded={open}
        className="pill"
        onClick={() => {
          setOpen((shown) => !shown);
          setSaid(undefined);
          setCreating(false);
        }}
        type="button"
      >
        Add to playlist
      </button>
      {open && (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <div
          aria-label="Add to playlist"
          className="popover"
          id={panelId}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setOpen(false);
            }
          }}
          role="dialog"
        >
          {playlists.length > 0 && (
            <ul className="popover-list">
              {playlists.map((playlist) => {
                const listed = playlist.videos.includes(videoId);

                return (
                  <li key={playlist.id}>
                    <button
                      aria-label={playlist.title}
                      aria-pressed={listed}
                      className="popover-item"
                      disabled={listed || busy}
                      onClick={() =>
                        write(
                          (current, listedId) =>
                            addToPlaylist(current, playlist.id, listedId),
                          playlist.title
                        )
                      }
                      type="button"
                    >
                      <span>{playlist.title}</span>
                      {listed && <span aria-hidden="true">✓</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {creating ? (
            <form
              className="new-playlist"
              onSubmit={(event) => {
                event.preventDefault();
                create();
              }}
            >
              <input
                ref={titleRef}
                aria-label="Title of the new playlist"
                maxLength={MAX_TITLE_LENGTH}
                onChange={({ target }) => setTitle(target.value)}
                placeholder="Title"
                type="text"
                value={title}
              />
              <button
                className="pill primary"
                disabled={!cleanText(title, MAX_TITLE_LENGTH) || busy}
                type="submit"
              >
                Create
              </button>
            </form>
          ) : (
            <button
              className="popover-item"
              disabled={busy}
              onClick={() => setCreating(true)}
              type="button"
            >
              {NEW_PLAYLIST_TEXT}
            </button>
          )}
          {said && (
            <p className="popover-status" role="status">
              {said}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default memo(AddToPlaylist);
