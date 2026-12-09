import { Fragment, useEffect, useRef, useState } from "react";
import {
  type Catalog,
  MAX_CATALOG_BYTES,
  parseCatalog,
} from "apps/autotube/catalog";
import { HIDE_LABEL, hideLabel } from "apps/autotube/CatalogLine";
import { type DefaultCatalog } from "apps/autotube/defaults";
import { pathIn } from "apps/autotube/folder";
import { countsText } from "apps/autotube/functions";
import {
  copyText,
  editCatalog,
  errorText,
  mayEditCatalogs,
  type OsFolder,
  shareLinkOf,
} from "apps/autotube/os";
import Row from "apps/autotube/SettingRow";
import { type CatalogHandle } from "apps/autotube/useCatalog";
import { type LibraryHandle } from "apps/autotube/useLibrary";
import {
  LINK_COPIED_TEXT,
  linkNotCopiedText,
  SHARE_LABEL,
} from "apps/autotube/VideoPage";


export const CATALOGS_TITLE = "Catalogs";
export const ON_SHOW_TEXT = "On show";
export const onShowText = (where: string): string =>
  `${ON_SHOW_TEXT} · ${where}`;
export const OPENED_FILE_TEXT = "a file you opened";
export const EDIT_LABEL = "Edit";
export const EDIT_HELP =
  "Opens the catalog in the OS's Catalog Crafter, where you edit it.";
export const editLabel = (name: string): string => `Edit ${name}`;
export const OPEN_FILE_LABEL = "Open";
export const OPEN_FILE_HELP = "Shows this catalog in place of the one on show.";
export const openLabel = (name: string): string => `Open ${name}`;
export const REMOVE_LABEL = "Remove…";
export const REMOVE_HELP =
  "Deletes the catalog's file from AutoTube's folder, after asking.";
export const removeLabel = (name: string): string => `Remove ${name}`;
export const removeQuestion = (name: string, folder: string): string =>
  `Remove ${name}? Its file is deleted from ${folder}.`;
export const CONFIRM_REMOVE_LABEL = "Remove";
export const removedText = (name: string): string => `Removed ${name}.`;
export const editingText = (name: string): string =>
  `Editing ${name} in the Catalog Crafter.`;
export const editingShownText = (name: string): string =>
  `${editingText(name)} Reload shows what you save there.`;
const refusalText = (error: unknown): string =>
  errorText(error) || "the OS refused it";
export const notEditedText = (name: string, error: unknown): string =>
  `${name} could not be edited: ${refusalText(error)}.`;
export const notOpenedText = (name: string, error: unknown): string =>
  `${name} could not be opened: ${refusalText(error)}.`;
export const notRemovedText = (name: string, error: unknown): string =>
  `${name} was not removed: ${refusalText(error)}.`;
export const notListedText = (error: unknown): string =>
  `The catalogs in AutoTube's folder could not be listed: ${refusalText(error)}.`;
export const COMES_WITH_OS_TEXT =
  "Comes with the OS, read-only: a video of it you add to a playlist is copied into your catalog.";
export const HIDDEN_CATALOGS_LABEL = "Hidden catalogs";
export const SHOW_LABEL = "Show";
export const showLabel = (title: string): string => `Show ${title}`;
export const notChangedText = (title: string, error: unknown): string =>
  `${title} was not changed: ${refusalText(error)}.`;
export const shareLabel = (title: string): string => `${SHARE_LABEL} ${title}`;
export const SHARE_HELP = "Copies a link that opens this catalog in AutoTube.";
export const NOTHING_LISTED_TEXT =
  "No catalog yet: choose a folder, or open a catalog, from the home page.";

export type FolderCatalog = {
  catalog: Catalog;
  path: string;
};

const CATALOG_FILE_NAME = /\.json$/i;

const textOf = (bytes: ArrayBuffer): string =>
  new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);

export const listFolderCatalogs = async (
  folder: OsFolder,
  except?: string
): Promise<FolderCatalog[]> => {
  const entries = await folder.list();
  const read = await Promise.all(
    entries
      .filter(
        ({ kind, name, size }) =>
          kind === "file" &&
          name !== except &&
          CATALOG_FILE_NAME.test(name) &&
          size <= MAX_CATALOG_BYTES
      )
      .sort((a, b) => a.name.localeCompare(b.name, "en"))
      .map(async ({ name }): Promise<FolderCatalog[]> => {
        try {
          const parsed = parseCatalog(textOf((await folder.read(name)).bytes));

          return "catalog" in parsed
            ? [{ catalog: parsed.catalog, path: name }]
            : [];
        } catch {
          return [];
        }
      })
  );

  return read.flat();
};

const catalogCountsText = ({ playlists, videos }: Catalog): string =>
  countsText(videos.length, playlists.length);

type CatalogsSectionProps = {
  catalog: CatalogHandle;
  headingId: string;
  library: LibraryHandle;
  scrolledTo?: boolean;
};

const CatalogsSection: FC<CatalogsSectionProps> = ({
  catalog,
  headingId,
  library,
  scrolledTo = false,
}) => {
  const { file, folder, inFolder, openFolderFile } = catalog;
  const shown = catalog.catalog;
  const { defaults, hide: hideDefault, show: showDefault } = library;
  const sectionRef = useRef<HTMLElement>(null);
  const mountedRef = useRef(false);
  const [others, setOthers] = useState<FolderCatalog[]>([]);
  const [listProblem, setListProblem] = useState<string>();
  const [listedAgain, setListedAgain] = useState(0);
  const [asking, setAsking] = useState<string>();
  const [note, setNote] = useState<{ failed: boolean; text: string }>();
  const mayEdit = mayEditCatalogs();
  const name = file?.name;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (scrolledTo) sectionRef.current?.scrollIntoView?.({ block: "start" });
  }, [scrolledTo]);

  useEffect((): (() => void) | undefined => {
    if (!folder) {
      setOthers([]);
      setListProblem(undefined);

      return undefined;
    }

    let live = true;
    const list = async (): Promise<void> => {
      try {
        const found = await listFolderCatalogs(folder, inFolder);

        if (!live) return;

        setOthers(found);
        setListProblem(undefined);
      } catch (error) {
        if (!live) return;

        setOthers([]);
        setListProblem(notListedText(error));
      }
    };

    list();

    return () => {
      live = false;
    };
  }, [folder, inFolder, listedAgain]);

  const say = (failed: boolean, text: string): void => {
    if (mountedRef.current) setNote({ failed, text });
  };

  const edited = async (
    edits: string,
    editing: Promise<void>,
    onShow: boolean
  ): Promise<void> => {
    setNote(undefined);

    try {
      await editing;
      say(false, onShow ? editingShownText(edits) : editingText(edits));
    } catch (error) {
      say(true, notEditedText(edits, error));
    }
  };

  const openOther = async (path: string): Promise<void> => {
    setNote(undefined);

    try {
      await openFolderFile(path);
    } catch (error) {
      say(true, notOpenedText(path, error));
    }
  };

  const remove = async (path: string): Promise<void> => {
    if (!folder) return;

    setAsking(undefined);
    setNote(undefined);

    try {
      await folder.delete(path);
      say(false, removedText(path));
    } catch (error) {
      say(true, notRemovedText(path, error));
    }

    if (mountedRef.current) setListedAgain((count) => count + 1);
  };

  const share = ({ address, title }: DefaultCatalog): void => {
    if (address === undefined) return;

    setNote(undefined);
    shareLinkOf({ playlist: address, title })
      .then(copyText)
      .then(() => say(false, LINK_COPIED_TEXT))
      .catch((error: unknown) => say(true, linkNotCopiedText(error)));
  };

  const setHidden = async (
    listed: DefaultCatalog,
    hidden: boolean
  ): Promise<void> => {
    setNote(undefined);

    try {
      await (hidden ? hideDefault(listed.id) : showDefault(listed.id));
    } catch (error) {
      say(true, notChangedText(listed.title, error));
    }
  };

  const shownDefaults = defaults.filter(({ hidden }) => !hidden);
  const hiddenDefaults = defaults.filter(({ hidden }) => hidden);
  const nothing =
    !catalog.loading &&
    !library.loading &&
    !file &&
    !folder &&
    defaults.length === 0;

  return (
    <section
      ref={sectionRef}
      aria-labelledby={headingId}
      className="settings-section"
    >
      <h2 className="section-title" id={headingId}>
        {CATALOGS_TITLE}
      </h2>
      {file && name !== undefined && (
        <Row
          help={onShowText(
            folder && inFolder !== undefined
              ? pathIn(folder, inFolder)
              : OPENED_FILE_TEXT
          )}
          label={name}
          value={shown ? catalogCountsText(shown) : catalog.problem}
        >
          {mayEdit && (
            <button
              aria-label={editLabel(name)}
              className="pill"
              onClick={() => edited(name, editCatalog(file.handle), true)}
              title={EDIT_HELP}
              type="button"
            >
              {EDIT_LABEL}
            </button>
          )}
        </Row>
      )}
      {folder &&
        others.map(({ catalog: listed, path }) => (
          <Fragment key={path}>
            <Row
              help={pathIn(folder, path)}
              label={path}
              value={catalogCountsText(listed)}
            >
              <button
                aria-label={openLabel(path)}
                className="pill"
                onClick={() => openOther(path)}
                title={OPEN_FILE_HELP}
                type="button"
              >
                {OPEN_FILE_LABEL}
              </button>
              {mayEdit && (
                <button
                  aria-label={editLabel(path)}
                  className="pill"
                  onClick={() =>
                    edited(
                      path,
                      folder
                        .fileHandle(path)
                        .then(({ handle }) => editCatalog(handle)),
                      false
                    )
                  }
                  title={EDIT_HELP}
                  type="button"
                >
                  {EDIT_LABEL}
                </button>
              )}
              <button
                aria-label={removeLabel(path)}
                className="pill"
                onClick={() => setAsking(path)}
                title={REMOVE_HELP}
                type="button"
              >
                {REMOVE_LABEL}
              </button>
            </Row>
            {asking === path && (
              <div aria-label="Remove" className="confirm" role="group">
                <p>{removeQuestion(path, folder.folder)}</p>
                <div className="sheet-buttons end">
                  <button
                    className="pill primary"
                    onClick={() => remove(path)}
                    type="button"
                  >
                    {CONFIRM_REMOVE_LABEL}
                  </button>
                  <button
                    className="pill"
                    onClick={() => setAsking(undefined)}
                    type="button"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </Fragment>
        ))}
      {listProblem && (
        <p className="sheet-problem" role="alert">
          {listProblem}
        </p>
      )}
      {shownDefaults.map((listed) => (
        <Row
          key={listed.id}
          help={COMES_WITH_OS_TEXT}
          label={listed.title}
          value={catalogCountsText(listed.catalog)}
        >
          {listed.address !== undefined && (
            <button
              aria-label={shareLabel(listed.title)}
              className="pill"
              onClick={() => share(listed)}
              title={SHARE_HELP}
              type="button"
            >
              {SHARE_LABEL}
            </button>
          )}
          <button
            aria-label={hideLabel(listed.title)}
            className="pill"
            onClick={() => setHidden(listed, true)}
            type="button"
          >
            {HIDE_LABEL}
          </button>
        </Row>
      ))}
      {hiddenDefaults.length > 0 && (
        <details className="hidden-catalogs">
          <summary>{HIDDEN_CATALOGS_LABEL}</summary>
          {hiddenDefaults.map((listed) => (
            <Row
              key={listed.id}
              help={COMES_WITH_OS_TEXT}
              label={listed.title}
              value={catalogCountsText(listed.catalog)}
            >
              <button
                aria-label={showLabel(listed.title)}
                className="pill"
                onClick={() => setHidden(listed, false)}
                type="button"
              >
                {SHOW_LABEL}
              </button>
            </Row>
          ))}
        </details>
      )}
      {nothing && <p className="note">{NOTHING_LISTED_TEXT}</p>}
      {note && (
        <p className={note.failed ? "sheet-problem" : "note"} role="status">
          {note.text}
        </p>
      )}
    </section>
  );
};

export default CatalogsSection;
