import { basename, dirname } from "path";
import { useCallback, useState, useSyncExternalStore } from "react";
import {
  DEFAULT_KIND_ICON,
  isBuiltInKind,
  type KindInfo,
  KINDS,
} from "components/apps/CatalogCrafter/kinds";
import useFileDrop from "components/system/Files/FileManager/useFileDrop";
import { tileColors } from "components/system/Library/covers";
import {
  type ListedSection,
  shareAddressOf,
} from "components/system/Library/items";
import StyledLibrary from "components/system/Library/StyledLibrary";
import {
  FROM_LINK_TEXT,
  LINKED_TEXT,
  PUBLIC_NOTE,
  WITH_THE_OS_TEXT,
} from "components/system/Library/texts";
import {
  type LibraryConfig,
  type LibraryItem,
  type LibraryKeptState,
  type LibraryRequest,
  type LibrarySection,
  type RecentItem,
} from "components/system/Library/types";
import useLibrary, {
  type LibraryState,
  pathOf,
} from "components/system/Library/useLibrary";
import { type LibraryLink } from "components/system/Library/useLibraryLink";
import Icon from "styles/common/Icon";
import { shortAddress } from "utils/apps/autonomiLinks";
import { type AutonomiProgress } from "utils/apps/autonomiSource";
import { CATALOG_IMPORTING_TEXT } from "utils/apps/catalogImport";
import {
  serverSyncSnapshot,
  subscribeSync,
  syncSnapshot,
} from "utils/apps/fileSync";
import {
  followedCatalogs,
  serverFollowedCatalogs,
  subscribeFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import { getFormattedSize } from "utils/functions";


export const FOLDER_LABEL = "Folder…";
export const CANCEL_LABEL = "Cancel";
export const CHOOSE_FOLDER_LABEL = "Choose folder…";
export const HIDE_LABEL = "Hide";
export const SHOW_LABEL = "Show";
export const SHOW_HIDDEN_LABEL = "Show hidden catalogs";
export const IMPORT_LABEL = "Import";
export const CHOOSE_FILE_LABEL = "Choose file…";
export const CATALOGS_LABEL = "Catalogs";
export const EDIT_LABEL = "Edit";
export const REMOVE_LABEL = "Remove";
export const SHARE_LABEL = "Share";
export const TRY_AGAIN_LABEL = "Try again";
export const HIDDEN_CATALOGS_LABEL = "Hidden catalogs";
export const FOLLOWED_MARK = "Followed";

const fromText = (item: LibraryItem | RecentItem): string => {
  if ("catalog" in item && item.catalog) return item.catalog.title;

  return "address" in item.source
    ? shortAddress(item.source.address)
    : (item.source.path.split("/").slice(-2, -1)[0] ?? "");
};

type TileKept = { onDiscard: () => void; words: LibraryKeptState };

const Tile: FC<{
  cover?: string;
  item: LibraryItem | RecentItem;
  kept?: TileKept;
  onRun: () => void;
  verb: string;
}> = ({ cover, item, kept, onRun, verb }) => {
  const [from, to] = tileColors(item.title);

  return (
    <div className="item">
      <button
        className="tile"
        onClick={onRun}
        title={`${verb} ${item.title}`}
        type="button"
      >
        <span
          className="cover"
          style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
        >
          {cover ? (
            <img alt="" src={cover} />
          ) : (
            <span className="letter" aria-hidden>
              {item.title.trim().charAt(0).toUpperCase() || "?"}
            </span>
          )}
          {kept && <span className="kept">{kept.words.mark}</span>}
          {item.system && <span className="system">{item.system}</span>}
        </span>
        <span className="name">{item.title}</span>
        <span className="from">{fromText(item)}</span>
      </button>
      {kept && (
        <button
          aria-label={`${kept.words.discardLabel} ${item.title}`}
          className="small fresh"
          onClick={kept.onDiscard}
          title={`${kept.words.discardLabel} ${item.title}`}
          type="button"
        >
          {kept.words.discardLabel}
        </button>
      )}
    </div>
  );
};

const keptOf = (
  state: LibraryState,
  item: LibraryItem | RecentItem
): TileKept | undefined => {
  const { kept } = state.config;
  const path = pathOf(item.source);

  return kept && path && state.kept.has(path)
    ? { onDiscard: () => state.askDiscard(item), words: kept }
    : undefined;
};

const UploadStatus: FC<{ flow: LibraryState["flow"] }> = ({ flow }) => {
  const { status } = flow;

  switch (status.state) {
    case "awaitingConfirmation":
      return (
        <div className="row">
          <p>{`Uploading costs ${status.cost.text}. ${PUBLIC_NOTE}`}</p>
          <button
            onClick={flow.pay}
            title={`${status.cost.atto} attos`}
            type="button"
          >
            Pay
          </button>
          <button onClick={flow.decline} type="button">
            Cancel
          </button>
        </div>
      );
    case "idle":
      // eslint-disable-next-line unicorn/no-null
      return null;
    case "retained":
      return (
        <div className="row">
          <p>{status.text}</p>
          <button onClick={flow.resume} type="button">
            Resume
          </button>
          <button onClick={flow.discard} type="button">
            Discard
          </button>
        </div>
      );
    case "uploaded":
      return (
        <>
          <div className="row">
            <p>Uploaded. Address:</p>
            <button onClick={flow.copyAddress} type="button">
              {status.copied ? "Copied" : "Copy"}
            </button>
          </div>
          <input
            aria-label="Autonomi address"
            className="address"
            spellCheck={false}
            type="text"
            value={status.address}
            readOnly
          />
        </>
      );
    case "uploading":
      return (
        <>
          <div className="row">
            <p>{status.text}</p>
            {status.cancellable && (
              <button onClick={flow.cancel} type="button">
                Cancel
              </button>
            )}
          </div>
          {flow.progress && (
            <progress
              aria-label="Upload progress"
              max={flow.progress.total}
              value={flow.progress.done}
            />
          )}
        </>
      );
    default:
      return <p>{status.text}</p>;
  }
};

const amountText = (loaded: number, total: number): string => {
  const part = getFormattedSize(loaded);
  const whole = getFormattedSize(total);
  const unit = whole.slice(whole.lastIndexOf(" "));

  return `${part.endsWith(unit) ? part.slice(0, -unit.length) : part} of ${whole}`;
};

const DownloadProgress: FC<{ progress: AutonomiProgress }> = ({ progress }) => {
  const sized = progress.phase === "downloading" ? progress : undefined;

  return (
    <div className="download">
      {sized && (
        <span className="amount">{amountText(sized.loaded, sized.total)}</span>
      )}
      <progress
        aria-label="Download progress"
        max={sized ? Math.max(1, sized.total) : undefined}
        value={sized?.loaded}
      />
    </div>
  );
};

const SectionTiles: FC<{ section: LibrarySection; state: LibraryState }> = ({
  section,
  state,
}) => {
  const { texts } = state.config;

  return section.items.length === 0 ? (
    <p className="empty">{section.problem ?? texts.noItems}</p>
  ) : (
    <div className="tiles">
      {section.items.map((item) => (
        <Tile
          key={item.id}
          cover={
            typeof item.cover === "string"
              ? item.cover
              : state.covers.get(item.id)
          }
          item={item}
          kept={keptOf(state, item)}
          onRun={() => {
            state.run(item).catch(() => {
              // empty
            });
          }}
          verb={texts.verb}
        />
      ))}
    </div>
  );
};

const CatalogSection: FC<{ section: LibrarySection; state: LibraryState }> = ({
  section,
  state,
}) => {
  const heading = section.problem
    ? section.title
    : `${section.title} (${section.items.length})`;

  return (
    <section aria-label={section.title}>
      {section.defaultCatalog ? (
        <div className="heading">
          <h2>{heading}</h2>
          <button
            aria-label={`${HIDE_LABEL} ${section.title}`}
            className="small"
            onClick={() => state.hide(section)}
            title={`${HIDE_LABEL} ${section.title}`}
            type="button"
          >
            {HIDE_LABEL}
          </button>
        </div>
      ) : (
        <h2>{heading}</h2>
      )}
      <SectionTiles section={section} state={state} />
    </section>
  );
};

const ImportLinked: FC<{ state: LibraryState; title: string }> = ({
  state,
  title,
}) => (
  <button
    aria-label={`${IMPORT_LABEL} ${title}`}
    className="small"
    disabled={state.busy}
    onClick={() => {
      state.importLinked().catch(() => {
        // empty
      });
    }}
    title={`${IMPORT_LABEL} ${title}`}
    type="button"
  >
    {IMPORT_LABEL}
  </button>
);

const LinkedSection: FC<{ state: LibraryState }> = ({ state }) => {
  const { linked } = state;

  // eslint-disable-next-line unicorn/no-null
  if (!linked) return null;

  const { item, read } = linked;
  const section = read.state === "read" ? read.section : undefined;
  const title = section?.title ?? linked.title;
  const tiles =
    section && item
      ? {
          ...section,
          items: [item, ...section.items.filter(({ id }) => id !== item.id)],
        }
      : section;

  return (
    <section aria-label={title} className="linked">
      <div className="heading">
        <h2>{section ? `${title} (${section.items.length})` : title}</h2>
        {section && <ImportLinked state={state} title={title} />}
      </div>
      <p className="note">{LINKED_TEXT}</p>
      {tiles && item && (
        <p className="note">{state.config.texts.linkedItemFirst}</p>
      )}
      {tiles ? (
        <SectionTiles section={tiles} state={state} />
      ) : read.state === "failed" ? (
        <div className="problem">
          <p className="empty">{read.problem}</p>
          <button className="small" onClick={state.retryLinked} type="button">
            {TRY_AGAIN_LABEL}
          </button>
        </div>
      ) : (
        <p className="empty">{CATALOG_IMPORTING_TEXT}</p>
      )}
    </section>
  );
};

const LinkedItemSection: FC<{ state: LibraryState }> = ({ state }) => {
  const { linkedItem } = state;

  // eslint-disable-next-line unicorn/no-null
  if (!linkedItem) return null;

  return (
    <section aria-label={linkedItem.title} className="linked-item">
      <h2>{linkedItem.title}</h2>
      <p className="note">{state.config.texts.linkedItem}</p>
      <SectionTiles
        section={{ items: [linkedItem], title: linkedItem.title }}
        state={state}
      />
    </section>
  );
};

const HiddenCatalogs: FC<{ state: LibraryState }> = ({ state }) => {
  const [open, setOpen] = useState(false);

  // eslint-disable-next-line unicorn/no-null
  if (state.hiddenSections.length === 0) return null;

  return (
    <div className="hidden-catalogs">
      <button
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
        type="button"
      >
        {SHOW_HIDDEN_LABEL}
      </button>
      {open && (
        <ul>
          {state.hiddenSections.map((section) => (
            <li key={section.path}>
              <span>{`${section.title} (${section.items.length})`}</span>
              <button
                aria-label={`${SHOW_LABEL} ${section.title}`}
                className="small"
                onClick={() => state.show(section)}
                title={`${SHOW_LABEL} ${section.title}`}
                type="button"
              >
                {SHOW_LABEL}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const kindOf = (
  config: LibraryConfig
): Pick<KindInfo, "icon" | "itemName" | "itemNamePlural"> =>
  isBuiltInKind(config.catalogKind)
    ? KINDS[config.catalogKind]
    : { icon: DEFAULT_KIND_ICON, itemName: "item", itemNamePlural: "items" };

type RowActions = "default" | "handed" | "hidden" | "linked" | "own";

const CatalogRow: FC<{
  actions: RowActions;
  followed: boolean;
  section: LibrarySection;
  shareAddress?: string;
  state: LibraryState;
}> = ({ actions, followed, section, shareAddress, state }) => {
  const kind = kindOf(state.config);
  const { path = "", size } = section;
  const title = section.title || basename(path);
  const count = section.items.length;
  const where = [
    ...(actions === "linked" && shareAddress
      ? [shortAddress(shareAddress), FROM_LINK_TEXT]
      : [
          basename(path),
          section.defaultCatalog ? WITH_THE_OS_TEXT : dirname(path),
        ]),
    `${count} ${count === 1 ? kind.itemName : kind.itemNamePlural}`,
    ...(size === undefined ? [] : [getFormattedSize(size)]),
  ].join(" · ");

  return (
    <li>
      <Icon alt="" imgSize={32} src={kind.icon} />
      <span className="text">
        <span className="name">{title}</span>
        <span className="where">{where}</span>
      </span>
      {followed && <span className="followed">{FOLLOWED_MARK}</span>}
      <span className="actions">
        {actions === "linked" && <ImportLinked state={state} title={title} />}
        {(actions === "handed" || actions === "own") && (
          <button
            aria-label={`${EDIT_LABEL} ${title}`}
            className="small"
            onClick={() => state.edit(section)}
            title={`${EDIT_LABEL} ${title}`}
            type="button"
          >
            {EDIT_LABEL}
          </button>
        )}
        {shareAddress && (
          <button
            aria-label={`${SHARE_LABEL} ${title}`}
            className="small"
            onClick={() => state.share(shareAddress, title)}
            title={`${SHARE_LABEL} ${title}`}
            type="button"
          >
            {SHARE_LABEL}
          </button>
        )}
        {actions === "default" && (
          <button
            aria-label={`${HIDE_LABEL} ${title}`}
            className="small"
            onClick={() => state.hide(section)}
            title={`${HIDE_LABEL} ${title}`}
            type="button"
          >
            {HIDE_LABEL}
          </button>
        )}
        {actions === "hidden" && (
          <button
            aria-label={`${SHOW_LABEL} ${title}`}
            className="small"
            onClick={() => state.show(section)}
            title={`${SHOW_LABEL} ${title}`}
            type="button"
          >
            {SHOW_LABEL}
          </button>
        )}
        {actions === "own" && (
          <button
            aria-label={`${REMOVE_LABEL} ${title}`}
            className="small"
            onClick={() => state.askRemove(section)}
            title={`${REMOVE_LABEL} ${title}`}
            type="button"
          >
            {REMOVE_LABEL}
          </button>
        )}
      </span>
    </li>
  );
};

const Catalogs: FC<{ state: LibraryState }> = ({ state }) => {
  const { texts } = state.config;
  const followed = useSyncExternalStore(
    subscribeFollowedCatalogs,
    followedCatalogs,
    serverFollowedCatalogs
  );
  const records = useSyncExternalStore(
    subscribeSync,
    syncSnapshot,
    serverSyncSnapshot
  );
  const isFollowed = (section: LibrarySection): boolean =>
    followed.some(({ path }) => path === section.path);
  const linked =
    state.linked?.read.state === "read"
      ? [
          {
            actions: "linked" as const,
            address: state.linked.address,
            section: state.linked.read.section,
          },
        ]
      : [];
  const handed =
    state.handedSection && !state.handedSection.problem
      ? [state.handedSection]
      : [];
  const rows: {
    actions: RowActions;
    address?: string;
    section: ListedSection;
  }[] = [
    ...linked,
    ...handed.map((section) => ({ actions: "handed" as const, section })),
    ...state.defaultSections.map((section) => ({
      actions: "default" as const,
      section,
    })),
    ...state.sections
      .filter(({ defaultCatalog, path }) => !defaultCatalog && path)
      .map((section) => ({ actions: "own" as const, section })),
  ];

  return (
    <>
      <section aria-label={texts.catalogsTitle} className="catalogs">
        <h2>{`${texts.catalogsTitle} (${rows.length})`}</h2>
        {rows.length === 0 ? (
          <p className="empty">{texts.noCatalogs}</p>
        ) : (
          <ul>
            {rows.map(({ actions, address, section }) => (
              <CatalogRow
                key={actions === "linked" ? `link:${address}` : section.path}
                actions={actions}
                followed={isFollowed(section)}
                section={section}
                shareAddress={
                  address ?? shareAddressOf(section, followed, records)
                }
                state={state}
              />
            ))}
          </ul>
        )}
      </section>
      {state.hiddenSections.length > 0 && (
        <section
          aria-label={HIDDEN_CATALOGS_LABEL}
          className="catalogs hidden-rows"
        >
          <h2>{`${HIDDEN_CATALOGS_LABEL} (${state.hiddenSections.length})`}</h2>
          <ul>
            {state.hiddenSections.map((section) => (
              <CatalogRow
                key={section.path}
                actions="hidden"
                followed={false}
                section={section}
                state={state}
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
};

const Systems: FC<{ config: LibraryConfig }> = ({ config }) => (
  <section aria-label={config.texts.systemsLabel}>
    <h2>{config.texts.systemsLabel}</h2>
    <table>
      <thead>
        <tr>
          {config.systemsHeadings.map((heading) => (
            <th key={heading}>{heading}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {config.systems.map(({ core, extensions, name }) => (
          <tr key={name}>
            <td>{name}</td>
            <td>{extensions.join(", ")}</td>
            <td>
              <code>{core}</code>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </section>
);

const Library: FC<{
  catalog?: string;
  config: LibraryConfig;
  id: string;
  link?: LibraryLink;
  request?: LibraryRequest;
}> = ({ catalog, config, id, link, request }) => {
  const state = useLibrary(id, config, { catalog, link, request });
  const { texts } = config;
  const { setView } = state;
  const [open, setOpen] = useState<"download" | "import">();
  const toggle = (row: "download" | "import"): void =>
    setOpen((shown) => (shown === row ? undefined : row));
  const showCatalogs = useCallback((): void => {
    setView("catalogs");
    setOpen("import");
  }, [setView]);
  const dropProps = useFileDrop({ id });
  const items = state.sections.flatMap(({ items: listed }) => listed);

  if (!state.folder) {
    return (
      <StyledLibrary {...dropProps}>
        <nav className="bar">
          <h1>{config.title}</h1>
        </nav>
        <div className="screen">
          <div className="setup">
            <h2>{texts.setupHeading}</h2>
            <p>{texts.chooseFolder}</p>
            <div className="buttons">
              <button onClick={state.chooseFolder} type="button">
                {CHOOSE_FOLDER_LABEL}
              </button>
              <button onClick={state.useDefaultFolder} type="button">
                {texts.defaultFolderLabel}
              </button>
            </div>
            {state.message && <p className="message">{state.message}</p>}
          </div>
          <LinkedSection state={state} />
          <LinkedItemSection state={state} />
          {state.handedSection && (
            <CatalogSection section={state.handedSection} state={state} />
          )}
          {state.defaultSections.map((section) => (
            <CatalogSection
              key={section.path}
              section={section}
              state={state}
            />
          ))}
          <HiddenCatalogs state={state} />
        </div>
      </StyledLibrary>
    );
  }

  return (
    <StyledLibrary {...dropProps}>
      <nav className="bar">
        <h1>{config.title}</h1>
        <button
          aria-pressed={state.view === "items"}
          onClick={() => state.setView("items")}
          type="button"
        >
          Library
        </button>
        <button
          aria-pressed={state.view === "catalogs"}
          onClick={showCatalogs}
          type="button"
        >
          {CATALOGS_LABEL}
        </button>
        {!config.hideSystems && (
          <button
            aria-pressed={state.view === "systems"}
            onClick={() => state.setView("systems")}
            type="button"
          >
            {texts.systemsLabel}
          </button>
        )}
        <button
          disabled={state.busy || state.flow.busy}
          onClick={state.upload}
          type="button"
        >
          {texts.uploadLabel}
        </button>
        <button
          aria-pressed={open === "download"}
          onClick={() => toggle("download")}
          type="button"
        >
          {texts.downloadLabel}
        </button>
        <button
          aria-pressed={open === "import"}
          onClick={() => toggle("import")}
          type="button"
        >
          {texts.importLabel}
        </button>
        <button onClick={state.chooseFolder} title={state.folder} type="button">
          {FOLDER_LABEL}
        </button>
      </nav>
      <div className="screen">
        {state.view === "systems" ? (
          <Systems config={config} />
        ) : state.view === "catalogs" ? (
          <Catalogs state={state} />
        ) : (
          <>
            <LinkedSection state={state} />
            <LinkedItemSection state={state} />
            {state.handedSection && (
              <CatalogSection section={state.handedSection} state={state} />
            )}
            {state.recent.length > 0 && (
              <section aria-label={texts.recentTitle}>
                <h2>{texts.recentTitle}</h2>
                <div className="tiles">
                  {state.recent.map((item) => (
                    <Tile
                      key={`recent:${"path" in item.source ? item.source.path : item.source.address}`}
                      cover={item.cover}
                      item={item}
                      kept={keptOf(state, item)}
                      onRun={() => {
                        state.run(item).catch(() => {
                          // empty
                        });
                      }}
                      verb={texts.verb}
                    />
                  ))}
                </div>
              </section>
            )}
            {state.defaultSections.map((section) => (
              <CatalogSection
                key={section.path}
                section={section}
                state={state}
              />
            ))}
            <HiddenCatalogs state={state} />
            {state.sections
              .filter(({ defaultCatalog }) => !defaultCatalog)
              .map((section) => (
                <CatalogSection
                  key={section.path ?? "folder"}
                  section={section}
                  state={state}
                />
              ))}
            {items.length === 0 &&
              state.sections.length === 0 &&
              !state.handedSection &&
              !state.linked &&
              !state.linkedItem && <p className="empty">{texts.noItems}</p>}
          </>
        )}
      </div>
      <footer>
        {open === "download" && (
          <div className="row">
            <input
              aria-label="Autonomi address to download"
              disabled={state.busy}
              onChange={({ target }) => state.setAddressText(target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  state.download().catch(() => {
                    // empty
                  });
                }
              }}
              placeholder="Autonomi Address"
              spellCheck={false}
              type="text"
              value={state.addressText}
            />
            <button
              disabled={state.busy || state.addressText.trim() === ""}
              onClick={state.download}
              type="button"
            >
              Download
            </button>
          </div>
        )}
        {open === "import" && (
          <div className="row">
            <input
              aria-label="Autonomi address of a catalog"
              disabled={state.busy}
              onChange={({ target }) =>
                state.setImportAddressText(target.value)
              }
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  state.importFromAddress().catch(() => {
                    // empty
                  });
                }
              }}
              placeholder="Autonomi Address"
              spellCheck={false}
              type="text"
              value={state.importAddressText}
            />
            <button
              disabled={state.busy || state.importAddressText.trim() === ""}
              onClick={state.importFromAddress}
              type="button"
            >
              {IMPORT_LABEL}
            </button>
            <button
              disabled={state.busy}
              onClick={state.importFromFile}
              type="button"
            >
              {CHOOSE_FILE_LABEL}
            </button>
          </div>
        )}
        {state.discardQuestion && config.kept && (
          <div
            aria-label={config.kept.discardLabel}
            className="question"
            role="alertdialog"
          >
            <p>{state.discardQuestion}</p>
            <div className="row">
              <button
                onClick={() => {
                  state.answerDiscard(true).catch(() => {
                    // empty
                  });
                }}
                type="button"
              >
                {config.kept.discardLabel}
              </button>
              <button
                onClick={() => {
                  state.answerDiscard(false).catch(() => {
                    // empty
                  });
                }}
                type="button"
              >
                {CANCEL_LABEL}
              </button>
            </div>
          </div>
        )}
        {state.removeQuestion && (
          <div
            aria-label={REMOVE_LABEL}
            className="question"
            role="alertdialog"
          >
            <p>{state.removeQuestion}</p>
            <div className="row">
              <button
                onClick={() => {
                  state.answerRemove(true).catch(() => {
                    // empty
                  });
                }}
                type="button"
              >
                {REMOVE_LABEL}
              </button>
              <button
                onClick={() => {
                  state.answerRemove(false).catch(() => {
                    // empty
                  });
                }}
                type="button"
              >
                {CANCEL_LABEL}
              </button>
            </div>
          </div>
        )}
        <UploadStatus flow={state.flow} />
        <div className="status">
          <p className="message" role="status">
            {state.message}
          </p>
          {state.downloadProgress && (
            <DownloadProgress progress={state.downloadProgress} />
          )}
        </div>
      </footer>
    </StyledLibrary>
  );
};

export default Library;
