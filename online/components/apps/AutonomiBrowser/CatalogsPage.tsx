import { dirname } from "path";
import { memo, useMemo, useState, useSyncExternalStore } from "react";
import { CATALOGS_TITLE } from "components/apps/AutonomiBrowser/builtInPages";
import {
  CatalogImportRow,
  type ImportNote,
  useCatalogImport,
} from "components/apps/AutonomiBrowser/CatalogImport";
import {
  copyCatalogLink,
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
  SHARE_LABEL,
  useCatalogAddresses,
} from "components/apps/AutonomiBrowser/catalogLinks";
import {
  countText,
  type SearchCatalog,
} from "components/apps/AutonomiBrowser/searchCatalogs";
import useSearchCatalogs from "components/apps/AutonomiBrowser/useSearchCatalogs";
import { KINDS } from "components/apps/CatalogCrafter/kinds";
import StyledButton from "components/system/Dialogs/StyledButton";
import { useFileSystemActions } from "contexts/fileSystem";
import Icon from "styles/common/Icon";
import {
  catalogKey,
  hideCatalog,
  showCatalog,
} from "utils/apps/defaultCatalogs";
import {
  followedCatalogs,
  serverFollowedCatalogs,
  subscribeFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import { getFormattedSize } from "utils/functions";


export const CATALOGS_TEXT =
  "AutoSearch, the home page, searches every address catalog listed here, all together: an address catalog names files on the Autonomi network, each with the words that describe it. Import one by its Autonomi address (a lasting address is followed, so newer versions come by themselves) or from a file of the OS. Make your own in the Catalog Crafter, under New ▾ › Addresses catalog, and its Open in Autonomi Browser lists it here; Edit opens a catalog there, Share copies a link to one on the Autonomi network, and Remove deletes its file.";
export const NO_SEARCH_CATALOGS_TEXT = "No address catalogs yet.";
export const EDIT_LABEL = "Edit";
export const REMOVE_CATALOG_LABEL = "Remove";
export const CANCEL_LABEL = "Cancel";
export const HIDE_LABEL = "Hide";
export const SHOW_LABEL = "Show";
export const HIDDEN_CATALOGS_LABEL = "Hidden catalogs";
export const OPEN_CRAFTER_LABEL = "Open Catalog Crafter";
export const WITH_OS_TEXT = "Comes with the OS";
export const FOLLOWED_TEXT = "Followed: newer versions come by themselves";
export const NOT_REMOVED_TEXT = "The catalog could not be removed.";

export const searchedText = (addresses: number, catalogs: number): string =>
  `Searching ${countText(addresses, catalogs)}.`;

export const removeQuestion = (
  title: string,
  name: string,
  folder: string
): string => `Remove ${title}? Its file, ${name}, is deleted from ${folder}.`;

export const removedText = (title: string): string => `Removed ${title}.`;

export const whereText = (catalog: SearchCatalog): string => {
  const count = catalog.items.length;

  return [
    catalog.name,
    catalog.folder,
    `${count} ${count === 1 ? "address" : "addresses"}`,
    getFormattedSize(catalog.size),
  ]
    .filter(Boolean)
    .join(" · ");
};

const CatalogName: FC<{ catalog: SearchCatalog }> = ({ catalog }) => (
  <span className="name">
    <Icon alt="" imgSize={16} src={KINDS.addresses.icon} />
    <span className="text">
      <strong>{catalog.title}</strong>
    </span>
  </span>
);

type CatalogsPageProps = {
  note?: ImportNote;
  onOpenInCrafter: (path?: string) => void;
};

const CatalogsPage: FC<CatalogsPageProps> = ({ note, onOpenInCrafter }) => {
  const { catalogs, entries, hidden, ready, refresh } = useSearchCatalogs();
  const importState = useCatalogImport(refresh);
  const { deletePath, readFile, stat, updateFolder } = useFileSystemActions();
  const addressFs = useMemo(() => ({ readFile, stat }), [readFile, stat]);
  const ownPaths = useMemo(
    () =>
      catalogs.flatMap(({ defaultCatalog, path }) =>
        defaultCatalog ? [] : [path]
      ),
    [catalogs]
  );
  const addresses = useCatalogAddresses(addressFs, ownPaths);
  const followed = useSyncExternalStore(
    subscribeFollowedCatalogs,
    followedCatalogs,
    serverFollowedCatalogs
  );
  const [removing, setRemoving] = useState<SearchCatalog>();
  const [message, setMessage] = useState<ImportNote | undefined>(note);
  const [showHidden, setShowHidden] = useState(false);
  const remove = async (catalog: SearchCatalog): Promise<void> => {
    setRemoving(undefined);

    try {
      if (!(await deletePath(catalog.path))) throw new Error(NOT_REMOVED_TEXT);

      await updateFolder(dirname(catalog.path), undefined, catalog.name);
      setMessage({ text: removedText(catalog.title) });
      await refresh();
    } catch (error) {
      setMessage({
        problem: true,
        text:
          error instanceof Error && error.message
            ? error.message
            : NOT_REMOVED_TEXT,
      });
    }
  };
  const share = (catalog: SearchCatalog, address: string): void => {
    copyCatalogLink(address, catalog.title)
      .then(() => setMessage({ text: LINK_COPIED_TEXT }))
      .catch(() => setMessage({ problem: true, text: LINK_NOT_COPIED_TEXT }));
  };
  return (
    <section aria-label={CATALOGS_TITLE} className="about catalogs">
      <h1>{CATALOGS_TITLE}</h1>
      <p>{CATALOGS_TEXT}</p>
      <CatalogImportRow state={importState} />
      {message && (
        <p
          className={message.problem ? "problem" : undefined}
          role={message.problem ? "alert" : "status"}
        >
          {message.text}
        </p>
      )}
      {ready && catalogs.length === 0 && <p>{NO_SEARCH_CATALOGS_TEXT}</p>}
      {catalogs.length > 0 && (
        <>
          <p className="count">
            {searchedText(entries.length, catalogs.length)}
          </p>
          <ul aria-label="Catalogs">
            {catalogs.map((catalog) => {
              const { defaultCatalog } = catalog;
              const record = followed.find(({ path }) => path === catalog.path);
              const asking = removing?.key === catalog.key;
              const address = defaultCatalog
                ? defaultCatalog.address
                : addresses.get(catalog.path);

              return (
                <li key={catalog.key}>
                  <CatalogName catalog={catalog} />
                  <span className="where">{whereText(catalog)}</span>
                  {(defaultCatalog || record) && (
                    <span className="state">
                      {defaultCatalog ? WITH_OS_TEXT : FOLLOWED_TEXT}
                    </span>
                  )}
                  <span className="actions">
                    {defaultCatalog ? (
                      <>
                        {address && (
                          <StyledButton
                            aria-label={`${SHARE_LABEL} ${catalog.title}`}
                            onClick={() => share(catalog, address)}
                            type="button"
                          >
                            {SHARE_LABEL}
                          </StyledButton>
                        )}
                        <StyledButton
                          aria-label={`${HIDE_LABEL} ${catalog.title}`}
                          onClick={() =>
                            hideCatalog(
                              catalogKey(defaultCatalog.app, defaultCatalog.id)
                            )
                          }
                          type="button"
                        >
                          {HIDE_LABEL}
                        </StyledButton>
                      </>
                    ) : (
                      <>
                        {address && (
                          <StyledButton
                            aria-label={`${SHARE_LABEL} ${catalog.title}`}
                            onClick={() => share(catalog, address)}
                            type="button"
                          >
                            {SHARE_LABEL}
                          </StyledButton>
                        )}
                        <StyledButton
                          aria-label={`${EDIT_LABEL} ${catalog.title}`}
                          onClick={() => onOpenInCrafter(catalog.path)}
                          type="button"
                        >
                          {EDIT_LABEL}
                        </StyledButton>
                        <StyledButton
                          aria-label={`${REMOVE_CATALOG_LABEL} ${catalog.title}`}
                          aria-pressed={asking}
                          onClick={() =>
                            setRemoving(asking ? undefined : catalog)
                          }
                          type="button"
                        >
                          {REMOVE_CATALOG_LABEL}
                        </StyledButton>
                      </>
                    )}
                  </span>
                  {asking && (
                    <div
                      aria-label={REMOVE_CATALOG_LABEL}
                      className="question"
                      role="alertdialog"
                    >
                      <p>
                        {removeQuestion(
                          catalog.title,
                          catalog.name,
                          catalog.folder ?? dirname(catalog.path)
                        )}
                      </p>
                      <span className="actions">
                        <StyledButton
                          onClick={() => {
                            remove(catalog).catch(() => {
                              // empty
                            });
                          }}
                          type="button"
                        >
                          {REMOVE_CATALOG_LABEL}
                        </StyledButton>
                        <StyledButton
                          onClick={() => setRemoving(undefined)}
                          type="button"
                        >
                          {CANCEL_LABEL}
                        </StyledButton>
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {hidden.length > 0 && (
        <div className="hidden-catalogs">
          <StyledButton
            aria-expanded={showHidden}
            onClick={() => setShowHidden((shown) => !shown)}
            type="button"
          >
            {`${HIDDEN_CATALOGS_LABEL} (${hidden.length})`}
          </StyledButton>
          {showHidden && (
            <ul aria-label={HIDDEN_CATALOGS_LABEL}>
              {hidden.map((catalog) => (
                <li key={catalog.key}>
                  <CatalogName catalog={catalog} />
                  <span className="where">{whereText(catalog)}</span>
                  <span className="actions">
                    <StyledButton
                      aria-label={`${SHOW_LABEL} ${catalog.title}`}
                      onClick={() => {
                        if (catalog.defaultCatalog) {
                          showCatalog(
                            catalogKey(
                              catalog.defaultCatalog.app,
                              catalog.defaultCatalog.id
                            )
                          );
                        }
                      }}
                      type="button"
                    >
                      {SHOW_LABEL}
                    </StyledButton>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="actions">
        <StyledButton onClick={() => onOpenInCrafter()} type="button">
          {OPEN_CRAFTER_LABEL}
        </StyledButton>
      </div>
    </section>
  );
};

export default memo(CatalogsPage);
