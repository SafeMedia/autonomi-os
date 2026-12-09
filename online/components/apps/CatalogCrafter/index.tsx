import { useEffect, useState, useSyncExternalStore } from "react";
import Editor, { NETWORK_TEXT } from "components/apps/CatalogCrafter/Editor";
import {
  DEFAULT_KIND_ICON,
  KIND_ORDER,
  KINDS,
} from "components/apps/CatalogCrafter/kinds";
import StyledCatalogCrafter from "components/apps/CatalogCrafter/StyledCatalogCrafter";
import useCatalogCrafter, {
  NO_CATALOGS_TEXT,
} from "components/apps/CatalogCrafter/useCatalogCrafter";
import { ADDRESS_INPUT_PROPS } from "components/apps/FileExplorer/AddressBar";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import StyledButton from "components/system/Dialogs/StyledButton";
import Icon from "styles/common/Icon";
import {
  checkFollowedCatalogs,
  followedCatalogs,
  RECHECK_ON_OPEN_MS,
  serverFollowedCatalogs,
  subscribeFollowedCatalogs,
} from "utils/apps/followedCatalogs";
import { getFormattedSize } from "utils/functions";


const CatalogCrafter: FC<ComponentProcessProps> = ({ id }) => {
  const state = useCatalogCrafter(id);
  const [choosingKind, setChoosingKind] = useState(false);
  const followed = useSyncExternalStore(
    subscribeFollowedCatalogs,
    followedCatalogs,
    serverFollowedCatalogs
  );

  useEffect(() => {
    checkFollowedCatalogs({ every: RECHECK_ON_OPEN_MS }).catch(() => {
      // empty
    });
  }, []);

  return (
    <StyledCatalogCrafter>
      <aside className="catalogs">
        <div className="toolbar row">
          <div className="new">
            <StyledButton
              aria-expanded={choosingKind}
              aria-haspopup="menu"
              onClick={() => setChoosingKind((choosing) => !choosing)}
            >
              New ▾
            </StyledButton>
            {choosingKind && (
              <div className="kinds" role="menu">
                {KIND_ORDER.map((kind) => (
                  <button
                    key={kind}
                    onClick={() => {
                      setChoosingKind(false);
                      state.newCatalog(kind).catch(() => {
                        // empty
                      });
                    }}
                    role="menuitem"
                    type="button"
                  >
                    <Icon alt="" imgSize={16} src={KINDS[kind].icon} />
                    {`${KINDS[kind].name} catalog`}
                  </button>
                ))}
                {state.kinds.length > 0 && <hr />}
                {state.kinds.map((info) => (
                  <button
                    key={info.kind}
                    onClick={() => {
                      setChoosingKind(false);
                      state.newCatalog(info.kind).catch(() => {
                        // empty
                      });
                    }}
                    role="menuitem"
                    type="button"
                  >
                    <Icon alt="" imgSize={16} src={info.icon} />
                    {`${info.name} catalog`}
                  </button>
                ))}
                <hr />
                <button
                  onClick={() => {
                    setChoosingKind(false);
                    state.newKind();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <Icon alt="" imgSize={16} src={DEFAULT_KIND_ICON} />
                  New kind…
                </button>
              </div>
            )}
          </div>
          <StyledButton onClick={state.openOther}>Open…</StyledButton>
          <StyledButton onClick={state.refresh}>Refresh</StyledButton>
        </div>
        <ul aria-label="Catalogs">
          {state.catalogs.length === 0 && (
            <li className="muted empty">{NO_CATALOGS_TEXT}</li>
          )}
          {state.catalogs.map((catalog) => {
            const networkState = state.networkStates.get(catalog.path);
            const { info } = catalog;
            const record = followed.find(({ path }) => path === catalog.path);
            const waiting =
              (record?.changes.length ?? 0) + (record?.changedHere ? 1 : 0);

            return (
              <li key={catalog.path}>
                <button
                  aria-current={
                    state.open?.path === catalog.path ? "true" : undefined
                  }
                  onClick={() => {
                    state.openCatalog(catalog.path).catch(() => {
                      // empty
                    });
                  }}
                  type="button"
                >
                  <Icon alt="" imgSize={32} src={info.icon} />
                  <span className="text">
                    <span className="name">
                      {catalog.title || catalog.name}
                    </span>
                    <span className="where">
                      {`${catalog.name} · ${catalog.folder} · ${catalog.items} ${catalog.items === 1 ? info.itemName : info.itemNamePlural} · ${getFormattedSize(catalog.size)}`}
                    </span>
                    <span className={`state ${networkState ?? ""}`}>
                      {networkState ? NETWORK_TEXT[networkState] : ""}
                    </span>
                    {record && (
                      <span
                        className={`state followed${waiting > 0 ? " waiting" : ""}`}
                      >
                        {waiting > 0
                          ? `Followed · ${waiting} to review`
                          : record.mode === "stay"
                            ? "Followed · staying on a version"
                            : "Followed"}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="download">
          <h3>Download from Autonomi</h3>
          <input
            aria-label="Catalog address"
            disabled={state.working}
            onChange={({ target }) => state.setAddressText(target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                state.download().catch(() => {
                  // empty
                });
              }
            }}
            placeholder="Autonomi Address"
            value={state.addressText}
            {...ADDRESS_INPUT_PROPS}
          />
          <StyledButton
            disabled={state.working || state.addressText.trim() === ""}
            onClick={state.download}
          >
            Download
          </StyledButton>
        </div>
        {state.unsavedQuestion && (
          <div
            aria-label="Unsaved changes"
            className="unsaved"
            role="alertdialog"
          >
            <p>{state.unsavedQuestion}</p>
            <div className="row">
              {(
                [
                  ["save", "Save first"],
                  ["discard", "Discard"],
                  ["cancel", "Cancel"],
                ] as const
              ).map(([answer, label]) => (
                <StyledButton
                  key={answer}
                  onClick={() => {
                    state.answerUnsaved(answer).catch(() => {
                      // empty
                    });
                  }}
                >
                  {label}
                </StyledButton>
              ))}
            </div>
          </div>
        )}
        <p className="message" role="status">
          {state.message}
        </p>
      </aside>
      <Editor state={state} />
    </StyledCatalogCrafter>
  );
};

export default CatalogCrafter;
