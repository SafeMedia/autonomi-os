import { memo, useCallback, useState } from "react";
import ContextMenu, { type MenuItem } from "apps/dbviewer/ContextMenu";
import { MoreIcon, PlusIcon, WarningIcon } from "apps/dbviewer/icons";
import KindIcon from "apps/dbviewer/KindIcon";
import {
  type Source,
  sourceLine,
  statusText,
} from "apps/dbviewer/openSource";


export const ADD_SOURCES_LABEL = "Add sources";
export const DETAILS_ITEM = "Details";
export const RAW_VIEWER_ITEM = "Raw viewer";
export const UPLOAD_ITEM = "Upload new version…";
export const REDOWNLOAD_ITEM = "Download again";
export const COPY_ADDRESS_ITEM = "Copy address";
export const REMOVE_ITEM = "Remove";

export const percentText = (done: number, total: number): string =>
  `${total > 0 ? Math.min(100, Math.floor((done / total) * 100)) : 0}%`;

type SourceChipsProps = {
  downloading: boolean;
  onAdd: () => void;
  onCopyAddress: (source: Source) => void;
  onDetails: (source: Source) => void;
  onRaw: (source: Source) => void;
  onRedownload: (source: Source) => void;
  onRemove: (source: Source) => void;
  onToggle: (source: Source) => void;
  onUpload: (source: Source) => void;
  sources: readonly Source[];
};

type OpenMenu = { at: { x: number; y: number }; source: Source };

const SourceChips: FC<SourceChipsProps> = ({
  downloading,
  onAdd,
  onCopyAddress,
  onDetails,
  onRaw,
  onRedownload,
  onRemove,
  onToggle,
  onUpload,
  sources,
}) => {
  const [menu, setMenu] = useState<OpenMenu>();
  const closeMenu = useCallback((): void => setMenu(undefined), []);
  const itemsOf = useCallback(
    (source: Source): MenuItem[] => [
      { label: DETAILS_ITEM, onSelect: () => onDetails(source) },
      { label: RAW_VIEWER_ITEM, onSelect: () => onRaw(source) },
      {
        disabled: !source.record.address || downloading,
        label: REDOWNLOAD_ITEM,
        onSelect: () => onRedownload(source),
      },
      {
        disabled: !source.db,
        label: UPLOAD_ITEM,
        onSelect: () => onUpload(source),
      },
      {
        disabled: !source.record.address,
        label: COPY_ADDRESS_ITEM,
        onSelect: () => onCopyAddress(source),
      },
      { kind: "separator" },
      { danger: true, label: REMOVE_ITEM, onSelect: () => onRemove(source) },
    ],
    [downloading, onCopyAddress, onDetails, onRaw, onRedownload, onRemove, onUpload]
  );

  return (
    <div aria-label="Sources" className="chips" role="list">
      {sources.map((source) => {
        const { record, status } = source;
        const title = [sourceLine(source), statusText(status)]
          .filter(Boolean)
          .join(" · ");
        const classes = ["chip"];

        if (!record.inSearch) classes.push("off");
        if (status.kind === "failed") classes.push("failed");

        return (
          <span key={record.id} className={classes.join(" ")} role="listitem">
            <button
              aria-label={`${record.name}${record.inSearch ? "" : " (not searched)"}`}
              aria-pressed={record.inSearch}
              className="chip-toggle"
              onClick={() => onToggle(source)}
              title={title}
              type="button"
            >
              {status.kind === "failed" ? (
                <WarningIcon size={14} />
              ) : (
                <KindIcon kind={record.kind} size={14} />
              )}
              <span className="chip-name">{record.name}</span>
              {status.kind === "indexing" && (
                <span className="chip-state" role="status">
                  {percentText(status.done, status.total)}
                </span>
              )}
            </button>
            <button
              aria-haspopup="menu"
              aria-label={`More for ${record.name}`}
              className="chip-more"
              onClick={(event) => {
                const { bottom, left } =
                  event.currentTarget.getBoundingClientRect();

                setMenu({ at: { x: left, y: bottom + 4 }, source });
              }}
              type="button"
            >
              <MoreIcon size={16} />
            </button>
          </span>
        );
      })}
      <button
        aria-label={ADD_SOURCES_LABEL}
        className="chip add"
        onClick={onAdd}
        title={ADD_SOURCES_LABEL}
        type="button"
      >
        <PlusIcon size={14} />
        <span className="chip-name">{ADD_SOURCES_LABEL}</span>
      </button>
      {menu && (
        <ContextMenu
          at={menu.at}
          items={itemsOf(menu.source)}
          label={`Menu for ${menu.source.record.name}`}
          onClose={closeMenu}
        />
      )}
    </div>
  );
};

export default memo(SourceChips);
