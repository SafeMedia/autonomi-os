import {
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { cleanText, MAX_TITLE_LENGTH } from "apps/automusic/catalog";
import { type DefaultCatalog } from "apps/automusic/defaults";
import { pathIn } from "apps/automusic/folder";
import {
  type CatalogCounts,
  countsOf,
  type FolderCatalog,
  listFolderCatalogs,
} from "apps/automusic/folderCatalogs";
import { plural, songCount } from "apps/automusic/format";
import { notSharedText } from "apps/automusic/links";
import {
  canEditCatalogs,
  canShare,
  editCatalog,
  errorText,
  openShare,
  type OsFolder,
} from "apps/automusic/os";
import { type CatalogHandle } from "apps/automusic/useCatalog";
import { type DefaultCatalogs } from "apps/automusic/useDefaultCatalogs";
import { nowUsingText } from "apps/automusic/useLoadCatalog";


export const CATALOGS_TITLE = "Catalogs";
export const catalogsHelpText = (canEdit: boolean): string =>
  `The catalogs AutoMusic shows: yours (the one on show, and the others in its folder, each to open${canEdit ? ", to edit in the OS's Catalog Crafter" : ""} or to remove, its file deleted) and the OS's, shown with yours from the start. The OS's are read-only: a song you like or put in a playlist is copied into your catalog; one hidden is no longer shown, and nothing of it is deleted.`;
export const ON_SHOW_TEXT = "On show";
export const OPENED_FILE_TEXT = "A file you opened";
export const WITH_OS_TEXT = "Comes with the OS";
export const WITH_PACK_TEXT = "Comes with AutoMusic";
export const NOTHING_TEXT =
  "No catalog is open, and the OS gives AutoMusic none.";
export const LISTING_TEXT = "Looking for other catalogs in the folder…";
export const EDIT_LABEL = "Edit";
export const OPEN_LABEL = "Open";
export const REMOVE_LABEL = "Remove";
export const CANCEL_LABEL = "Cancel";
export const SHARE_LABEL = "Share";
export const HIDE_LABEL = "Hide";
export const SHOW_LABEL = "Show";
export const HIDDEN_CATALOGS_LABEL = "Hidden catalogs";
export const SHOW_HIDDEN_LABEL = "Show hidden catalogs";
export const hiddenCountText = (count: number): string =>
  `${count} ${count === 1 ? "catalog is" : "catalogs are"} hidden.`;
export const countsText = ({
  albums,
  playlists,
  songs,
}: CatalogCounts): string =>
  `${songCount(songs)} · ${plural(albums, "album")} · ${plural(playlists, "playlist")}`;
export const defaultCatalogText = ({ catalog, from }: DefaultCatalog): string =>
  `${countsText(countsOf(catalog))} · ${from === "pack" ? WITH_PACK_TEXT : WITH_OS_TEXT}`;
export const folderCatalogText = (
  { counts, name, title }: FolderCatalog,
  folder: OsFolder
): string =>
  [...(title ? [title] : []), countsText(counts), pathIn(folder, name)].join(
    " · "
  );
export const defaultHiddenText = (title: string, hidden: boolean): string =>
  hidden ? `${title} is hidden.` : `${title} is shown again.`;
export const defaultNotChangedText = (
  title: string,
  hidden: boolean,
  error: unknown
): string =>
  `${title} could not be ${hidden ? "hidden" : "shown"}: ${errorText(error) || "the OS refused it"}.`;
export const removeQuestion = (name: string, folder: string): string =>
  `Remove ${name}? Its file is deleted from ${folder}.`;
export const removedText = (name: string): string => `Removed ${name}.`;
export const notRemovedText = (name: string, error: unknown): string =>
  `${name} could not be removed: ${errorText(error) || "the OS refused it"}.`;
export const editingText = (name: string, onShow: boolean): string =>
  `${name} is open in the Catalog Crafter.${onShow ? " Reload shows what you save there." : ""}`;
export const notEditedText = (name: string, error: unknown): string =>
  `${name} could not be opened in the Catalog Crafter: ${errorText(error) || "the OS refused it"}.`;
export const notOpenedText = (name: string, error: unknown): string =>
  `${name} could not be opened: ${errorText(error) || "the OS refused it"}.`;
export const notListedText = (error: unknown): string =>
  `The folder's other catalogs could not be listed: ${errorText(error) || "the OS refused it"}.`;

type Note = { failed: boolean; text: string };

type CatalogsSectionProps = {
  catalog: CatalogHandle;
  counts: CatalogCounts;
  defaults: DefaultCatalogs;
  scrolledTo?: boolean;
  version?: number;
};

const CatalogRow: FC<{
  children?: ReactNode;
  help: string;
  label: string;
  question?: string;
}> = ({ children, help, label, question }) => (
  <div
    aria-label={question}
    className="setting"
    role={question === undefined ? undefined : "group"}
  >
    <div className="words">
      <span className="label">{label}</span>
      <p className="help">{question ?? help}</p>
    </div>
    <div className="choices">{children}</div>
  </div>
);

const CatalogsSection: FC<CatalogsSectionProps> = ({
  catalog,
  counts,
  defaults,
  scrolledTo = false,
  version = 0,
}) => {
  const { file, folder, inFolder, open, problem } = catalog;
  const shown = catalog.catalog;
  const canEdit = canEditCatalogs();
  const sharing = canShare();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mountedRef = useRef(false);
  const [others, setOthers] = useState<FolderCatalog[]>();
  const [asking, setAsking] = useState<string>();
  const [showHidden, setShowHidden] = useState(false);
  const [note, setNote] = useState<Note>();
  const [listed, setListed] = useState(0);
  const shownDefaults = defaults.catalogs.filter(({ hidden }) => !hidden);
  const hiddenDefaults = defaults.catalogs.filter(({ hidden }) => hidden);
  const where =
    inFolder !== undefined && folder
      ? pathIn(folder, inFolder)
      : OPENED_FILE_TEXT;
  const shownHelp = [
    ON_SHOW_TEXT,
    ...(shown?.title ? [shown.title] : []),
    problem ? problem.replace(/\.$/, "") : countsText(counts),
    where,
  ].join(" · ");
  const nothing =
    !file &&
    others !== undefined &&
    others.length === 0 &&
    defaults.catalogs.length === 0;

  const say = useCallback((text: string, failed = false): void => {
    if (mountedRef.current) setNote({ failed, text });
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (scrolledTo) headingRef.current?.scrollIntoView?.({ block: "start" });
  }, [scrolledTo]);

  useEffect((): (() => void) | undefined => {
    if (!folder) {
      setOthers([]);

      return undefined;
    }

    let live = true;

    setOthers(undefined);
    listFolderCatalogs(folder, inFolder)
      .then((found) => {
        if (live) setOthers(found);
      })
      .catch((error: unknown) => {
        if (live) {
          setOthers([]);
          say(notListedText(error), true);
        }
      });

    return () => {
      live = false;
    };
  }, [folder, inFolder, listed, say, version]);

  const editShown = useCallback((): void => {
    if (!file) return;

    const { handle, name } = file;

    editCatalog(handle)
      .then(() => say(editingText(name, true)))
      .catch((error: unknown) => say(notEditedText(name, error), true));
  }, [file, say]);
  const editOther = useCallback(
    async (name: string): Promise<void> => {
      if (!folder) return;

      try {
        const { handle } = await folder.fileHandle(name);

        await editCatalog(handle);
        say(editingText(name, false));
      } catch (error) {
        say(notEditedText(name, error), true);
      }
    },
    [folder, say]
  );
  const openOther = useCallback(
    async (name: string): Promise<void> => {
      if (!folder) return;

      try {
        const { bytes } = await folder.read(name);
        const { handle, name: fileName } = await folder.fileHandle(name);

        open({
          bytes,
          handle,
          inFolder: { folder: folder.folder, path: name },
          name: fileName,
        });
        say(nowUsingText(name));
      } catch (error) {
        say(notOpenedText(name, error), true);
      }
    },
    [folder, open, say]
  );
  const removeOther = useCallback(
    async (name: string): Promise<void> => {
      if (!folder) return;

      setAsking(undefined);

      try {
        await folder.delete(name);
        say(removedText(name));
        if (mountedRef.current) setListed((count) => count + 1);
      } catch (error) {
        say(notRemovedText(name, error), true);
      }
    },
    [folder, say]
  );
  const shareDefault = useCallback(
    ({ address, title }: DefaultCatalog): void => {
      if (address === undefined) return;

      const named = cleanText(title, MAX_TITLE_LENGTH);

      setNote(undefined);
      openShare({
        playlist: address,
        ...(named !== undefined && { title: named }),
      }).catch((error: unknown) => say(notSharedText(error), true));
    },
    [say]
  );
  const changeHidden = useCallback(
    async (one: DefaultCatalog, hidden: boolean): Promise<void> => {
      try {
        await (hidden ? defaults.hide(one.id) : defaults.show(one.id));
        say(defaultHiddenText(one.title, hidden));
      } catch (error) {
        say(defaultNotChangedText(one.title, hidden, error), true);
      }
    },
    [defaults, say]
  );

  return (
    <>
      <h2 ref={headingRef}>{CATALOGS_TITLE}</h2>
      <p className="dim">{catalogsHelpText(canEdit)}</p>
      {file && (
        <CatalogRow help={shownHelp} label={file.name}>
          {canEdit && (
            <button
              aria-label={`${EDIT_LABEL} ${file.name}`}
              className="pill"
              onClick={editShown}
              type="button"
            >
              {EDIT_LABEL}
            </button>
          )}
        </CatalogRow>
      )}
      {folder && others === undefined && (
        <p className="dim" role="status">
          {LISTING_TEXT}
        </p>
      )}
      {folder &&
        others?.map((one) => {
          const question =
            asking === one.name
              ? removeQuestion(one.name, folder.folder)
              : undefined;

          return (
            <CatalogRow
              key={one.name}
              help={folderCatalogText(one, folder)}
              label={one.name}
              question={question}
            >
              {question === undefined ? (
                <>
                  <button
                    aria-label={`${OPEN_LABEL} ${one.name}`}
                    className="pill"
                    onClick={() => {
                      openOther(one.name).catch(() => {
                        // empty
                      });
                    }}
                    type="button"
                  >
                    {OPEN_LABEL}
                  </button>
                  {canEdit && (
                    <button
                      aria-label={`${EDIT_LABEL} ${one.name}`}
                      className="pill"
                      onClick={() => {
                        editOther(one.name).catch(() => {
                          // empty
                        });
                      }}
                      type="button"
                    >
                      {EDIT_LABEL}
                    </button>
                  )}
                  <button
                    aria-label={`${REMOVE_LABEL} ${one.name}`}
                    className="pill"
                    onClick={() => setAsking(one.name)}
                    type="button"
                  >
                    {REMOVE_LABEL}
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="pill ghost"
                    onClick={() => setAsking(undefined)}
                    type="button"
                  >
                    {CANCEL_LABEL}
                  </button>
                  <button
                    className="pill danger"
                    onClick={() => {
                      removeOther(one.name).catch(() => {
                        // empty
                      });
                    }}
                    type="button"
                  >
                    {REMOVE_LABEL}
                  </button>
                </>
              )}
            </CatalogRow>
          );
        })}
      {shownDefaults.map((one) => (
        <CatalogRow
          key={one.id}
          help={defaultCatalogText(one)}
          label={one.title}
        >
          {sharing && one.address !== undefined && (
            <button
              aria-label={`${SHARE_LABEL} ${one.title}`}
              className="pill"
              onClick={() => shareDefault(one)}
              type="button"
            >
              {SHARE_LABEL}
            </button>
          )}
          <button
            aria-label={`${HIDE_LABEL} ${one.title}`}
            className="pill"
            onClick={() => {
              changeHidden(one, true).catch(() => {
                // empty
              });
            }}
            type="button"
          >
            {HIDE_LABEL}
          </button>
        </CatalogRow>
      ))}
      {hiddenDefaults.length > 0 && (
        <CatalogRow
          help={hiddenCountText(hiddenDefaults.length)}
          label={HIDDEN_CATALOGS_LABEL}
        >
          <button
            aria-expanded={showHidden}
            className="pill"
            onClick={() => setShowHidden((was) => !was)}
            type="button"
          >
            {SHOW_HIDDEN_LABEL}
          </button>
        </CatalogRow>
      )}
      {showHidden &&
        hiddenDefaults.map((one) => (
          <CatalogRow
            key={one.id}
            help={defaultCatalogText(one)}
            label={one.title}
          >
            <button
              aria-label={`${SHOW_LABEL} ${one.title}`}
              className="pill"
              onClick={() => {
                changeHidden(one, false).catch(() => {
                  // empty
                });
              }}
              type="button"
            >
              {SHOW_LABEL}
            </button>
          </CatalogRow>
        ))}
      {nothing && <p className="dim">{NOTHING_TEXT}</p>}
      {note && (
        <p
          className={note.failed ? undefined : "dim"}
          role={note.failed ? "alert" : "status"}
        >
          {note.text}
        </p>
      )}
    </>
  );
};

export default memo(CatalogsSection);
