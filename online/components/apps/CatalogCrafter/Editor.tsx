import { basename } from "path";
import { Fragment, useId, useState } from "react";
import KindEditor from "components/apps/CatalogCrafter/KindEditor";
import {
  type CatalogItem,
  type FieldSpec,
  type ItemSource,
  KINDS,
  normalizeTags,
} from "components/apps/CatalogCrafter/kinds";
import Lasting from "components/apps/CatalogCrafter/Lasting";
import {
  type CatalogCrafterState,
  type NetworkState,
  UNSAVED_TEXT,
} from "components/apps/CatalogCrafter/useCatalogCrafter";
import StyledButton from "components/system/Dialogs/StyledButton";
import Icon from "styles/common/Icon";
import { APP_CATALOG_KIND } from "utils/apps/appCatalog";
import { shortAddress } from "utils/apps/autonomiLinks";
import { getFormattedSize } from "utils/functions";


export const NETWORK_TEXT: Readonly<Record<NetworkState, string>> = {
  changed: "Changed since its upload",
  notUploaded: "Not on Autonomi",
  uploaded: "On Autonomi as it is",
};
export const PUBLIC_NOTE =
  "An upload is public and permanent: anyone with its address can read it.";
export const KEEP_KIND_TITLE =
  "This catalog is of a kind of its own, defined in its file. Keep the kind to make more catalogs of it and to change it.";

export const TYPE_PLACEHOLDERS: Readonly<Record<string, string>> = {
  documents: "application/pdf",
  flash: "application/x-shockwave-flash",
  music: "audio/mpeg",
  videos: "video/mp4",
};

const sourceText = (source: ItemSource): string =>
  "address" in source
    ? source.address
      ? shortAddress(source.address)
      : "—"
    : basename(source.path);

const timeText = (seconds?: number): string => {
  if (seconds === undefined) return "";

  const whole = Math.round(seconds);

  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

const keyFieldText = (item: CatalogItem, spec?: FieldSpec): string => {
  if (!spec) return "";

  const value = item.fields[spec.key];

  if (value === undefined) return "";

  return spec.unit === "seconds" ? timeText(Number(value)) : String(value);
};

const imageSrc = (image: CatalogItem["image"]): string | undefined =>
  typeof image === "string" ? image : undefined;

const imageText = (image: CatalogItem["image"]): string => {
  if (image === undefined) return "None";
  if (typeof image === "string") return "In the catalog";

  return "address" in image ? shortAddress(image.address) : image.path;
};

const UploadStatus: FC<{ flow: CatalogCrafterState["flow"] }> = ({ flow }) => {
  const { status } = flow;

  switch (status.state) {
    case "awaitingConfirmation":
      return (
        <>
          <p>{`Uploading costs ${status.cost.text}. ${PUBLIC_NOTE}`}</p>
          <div className="row">
            <StyledButton
              onClick={flow.pay}
              title={`${status.cost.atto} attos`}
            >
              Pay
            </StyledButton>
            <StyledButton onClick={flow.decline}>Cancel</StyledButton>
          </div>
        </>
      );
    case "idle":
      // eslint-disable-next-line unicorn/no-null
      return null;
    case "retained":
      return (
        <div className="row">
          <p>{status.text}</p>
          <StyledButton onClick={flow.resume}>Resume</StyledButton>
          <StyledButton onClick={flow.discard}>Discard</StyledButton>
        </div>
      );
    case "uploaded":
      return (
        <>
          <div className="row">
            <p>Uploaded. Address:</p>
            <StyledButton onClick={flow.copyAddress}>
              {status.copied ? "Copied" : "Copy"}
            </StyledButton>
            <StyledButton onClick={flow.openInBrowser}>Open</StyledButton>
          </div>
          <input
            aria-label="Autonomi address"
            className="address"
            spellCheck={false}
            type="text"
            value={status.address}
            readOnly
          />
          {status.note && <p>{status.note}</p>}
        </>
      );
    case "uploading":
      return (
        <>
          <div className="row">
            <p>{status.text}</p>
            {status.cancellable && (
              <StyledButton onClick={flow.cancel}>Cancel</StyledButton>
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

const TagsInput: FC<{
  id: string;
  onChange: (tags: string[]) => void;
  tags?: string[];
}> = ({ id, onChange, tags }) => {
  const [text, setText] = useState(() => (tags ?? []).join(", "));

  return (
    <input
      id={id}
      onBlur={() => setText((tags ?? []).join(", "))}
      onChange={({ target }) => {
        setText(target.value);
        onChange(normalizeTags(target.value.split(",")));
      }}
      placeholder="Comma-separated"
      type="text"
      value={text}
    />
  );
};

const ItemFields: FC<{
  item: CatalogItem;
  state: CatalogCrafterState;
}> = ({ item, state }) => {
  const info = state.open?.catalog.info ?? KINDS.files;
  const ids = useId();
  const sourceIsAddress = "address" in item.source;
  const isApp = info.kind === APP_CATALOG_KIND;
  const update = (change: Partial<CatalogItem>): void =>
    state.updateItem(item.id, change);
  const setField = (
    key: string,
    value: string,
    type: FieldSpec["type"]
  ): void =>
    update({
      fields: {
        ...item.fields,
        [key]:
          value === "" ? undefined : type === "number" ? Number(value) : value,
      },
    });

  return (
    <div className="fields">
      <label htmlFor={`${ids}-title`}>Title</label>
      <input
        id={`${ids}-title`}
        onChange={({ target }) => update({ title: target.value })}
        type="text"
        value={item.title}
      />
      <label htmlFor={`${ids}-description`}>Description</label>
      <textarea
        id={`${ids}-description`}
        onChange={({ target }) => update({ description: target.value })}
        value={item.description ?? ""}
      />
      <label htmlFor={`${ids}-tags`}>Tags</label>
      <TagsInput
        key={item.id}
        id={`${ids}-tags`}
        onChange={(tags) => update({ tags })}
        tags={item.tags}
      />
      <label htmlFor={`${ids}-source`}>Source</label>
      <div className="row">
        <select
          aria-label="Where the file is"
          onChange={({ target }) =>
            update({
              source:
                target.value === "address" ? { address: "" } : { path: "" },
            })
          }
          value={sourceIsAddress ? "address" : "path"}
        >
          <option value="address">Autonomi address</option>
          <option value="path">File of the OS</option>
        </select>
        <input
          id={`${ids}-source`}
          onChange={({ target }) =>
            update({
              source: sourceIsAddress
                ? { address: target.value.trim() }
                : { path: target.value },
            })
          }
          placeholder={sourceIsAddress ? "Autonomi Address" : "/Users/Public/…"}
          spellCheck={false}
          style={{ flex: 1 }}
          type="text"
          value={
            "address" in item.source ? item.source.address : item.source.path
          }
        />
        {(isApp || !sourceIsAddress) && (
          <StyledButton
            disabled={state.readingPacks.has(item.id)}
            onClick={() => state.pickSourceFile(item.id)}
          >
            {isApp ? "Choose pack…" : "Choose file…"}
          </StyledButton>
        )}
      </div>
      { }
      {!isApp && (
        <>
          <label htmlFor={`${ids}-type`}>Type</label>
          <input
            id={`${ids}-type`}
            onChange={({ target }) =>
              update({ contentType: target.value.trim() || undefined })
            }
            placeholder={
              Object.hasOwn(TYPE_PLACEHOLDERS, info.kind)
                ? TYPE_PLACEHOLDERS[info.kind]
                : undefined
            }
            spellCheck={false}
            type="text"
            value={item.contentType ?? ""}
          />
        </>
      )}
      <label htmlFor={`${ids}-size`}>Size (bytes)</label>
      <input
        id={`${ids}-size`}
        min={0}
        onChange={({ target }) =>
          update({
            size: target.value === "" ? undefined : Number(target.value),
          })
        }
        type="number"
        value={item.size ?? ""}
      />
      {info.fields.map((spec) => (
        <Fragment key={spec.key}>
          <label htmlFor={`${ids}-${spec.key}`}>{spec.label}</label>
          {spec.options ? (
            <select
              id={`${ids}-${spec.key}`}
              onChange={({ target }) =>
                setField(spec.key, target.value, spec.type)
              }
              value={String(item.fields[spec.key] ?? "")}
            >
              <option value="">—</option>
              {spec.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          ) : (
            <input
              id={`${ids}-${spec.key}`}
              onChange={({ target }) =>
                setField(spec.key, target.value, spec.type)
              }
              placeholder={spec.placeholder}
              type={spec.type}
              value={item.fields[spec.key] ?? ""}
            />
          )}
        </Fragment>
      ))}
      <label htmlFor={`${ids}-picture`}>Picture</label>
      <div className="picture">
        {imageSrc(item.image) && <img alt="" src={imageSrc(item.image)} />}
        <span id={`${ids}-picture`}>{imageText(item.image)}</span>
        <StyledButton onClick={() => state.pickImage(item.id)}>
          Choose picture…
        </StyledButton>
        {item.image !== undefined && (
          <StyledButton onClick={() => update({ image: undefined })}>
            Remove
          </StyledButton>
        )}
      </div>
    </div>
  );
};

const Editor: FC<{ state: CatalogCrafterState }> = ({ state }) => {
  const [showVersions, setShowVersions] = useState(false);
  const { open } = state;

  if (state.kindDraft) return <KindEditor state={state} />;
  if (!open) {
    return (
      <div className="editor">
        <p className="welcome">
          Choose a catalog on the left to edit it, make a new one from a sample
          with New, open one from anywhere, or download one from the Autonomi
          network by its address.
        </p>
      </div>
    );
  }

  const { info } = open.catalog;
  const apps = info.kind === APP_CATALOG_KIND;
  const keyField = info.fields[0];
  const selected = open.catalog.items.find(({ id }) => id === state.selectedId);
  const networkState = state.networkStates.get(open.path);

  return (
    <div className="editor">
      <header>
        <div className="title">
          <Icon alt="" imgSize={32} src={info.icon} />
          <input
            aria-label="Catalog title"
            onChange={({ target }) => state.setTitle(target.value)}
            placeholder={`${info.name} catalog`}
            type="text"
            value={open.catalog.title}
          />
        </div>
        <p className="muted">
          {`${info.name} · ${open.path} · ${open.catalog.items.length} ${open.catalog.items.length === 1 ? info.itemName : info.itemNamePlural}`}
          {networkState && ` · ${NETWORK_TEXT[networkState]}`}
          {open.dirty && ` · ${UNSAVED_TEXT}`}
        </p>
        <div className="row">
          <StyledButton disabled={!open.dirty} onClick={state.save}>
            Save
          </StyledButton>
          <StyledButton onClick={state.saveAs}>Save as…</StyledButton>
          <StyledButton
            disabled={state.flow.busy || state.flow.held}
            onClick={state.upload}
          >
            Upload to Autonomi
          </StyledButton>
          {info.app && (
            <StyledButton onClick={state.openInApp}>
              {`Open in ${info.app.name}`}
            </StyledButton>
          )}
          {info.custom && state.kindKept && (
            <StyledButton onClick={() => state.editKind(open.catalog.kind)}>
              Edit kind…
            </StyledButton>
          )}
          {info.custom && !state.kindKept && (
            <StyledButton onClick={state.keepKind} title={KEEP_KIND_TITLE}>
              Keep this kind
            </StyledButton>
          )}
          <StyledButton onClick={() => setShowVersions((shown) => !shown)}>
            {`Versions (${state.versions.length})`}
          </StyledButton>
          <StyledButton onClick={state.closeCatalog}>Close</StyledButton>
        </div>
      </header>
      <Lasting state={state} />
      {showVersions && (
        <section className="versions">
          <h3>Versions on Autonomi</h3>
          {state.versions.length === 0 ? (
            <p className="muted">
              Not uploaded yet. Each upload of this file is a version, at an
              address of its own; the newest is listed first.
            </p>
          ) : (
            <ol>
              {state.versions.map(({ address, at }) => (
                <li key={address}>
                  <code>{address}</code>
                  {` · ${new Date(at).toLocaleString("en-US")}`}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
      <section>
        <div className="row">
          <h3>{info.itemNamePlural}</h3>
          <StyledButton
            onClick={state.addItem}
          >{`Add ${info.itemName}`}</StyledButton>
          {selected && (
            <>
              <StyledButton onClick={() => state.moveItem(selected.id, -1)}>
                Up
              </StyledButton>
              <StyledButton onClick={() => state.moveItem(selected.id, 1)}>
                Down
              </StyledButton>
              <StyledButton onClick={() => state.removeItem(selected.id)}>
                Remove
              </StyledButton>
            </>
          )}
        </div>
        <table className="items">
          <thead>
            <tr>
              <th>Title</th>
              <th>Source</th>
              {!apps && <th>Type</th>}
              <th>Size</th>
              {keyField && <th>{keyField.label}</th>}
            </tr>
          </thead>
          <tbody>
            {open.catalog.items.map((item) => (
              <tr
                key={item.id}
                aria-selected={item.id === state.selectedId}
                onClick={() => state.selectItem(item.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    state.selectItem(item.id);
                  }
                }}
                tabIndex={0}
              >
                <td>{item.title || "(untitled)"}</td>
                <td>{sourceText(item.source)}</td>
                {!apps && <td>{item.contentType ?? ""}</td>}
                <td>
                  {item.size === undefined ? "" : getFormattedSize(item.size)}
                </td>
                {keyField && <td>{keyFieldText(item, keyField)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {selected && <ItemFields item={selected} state={state} />}
      <section className="upload">
        <UploadStatus flow={state.flow} />
      </section>
    </div>
  );
};

export default Editor;
