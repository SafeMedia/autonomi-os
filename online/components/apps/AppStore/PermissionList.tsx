import { memo } from "react";
import { type PermissionLine } from "components/apps/AppStore/functions";
import { type Grants, type PermissionKey } from "utils/apps/manifest";
import {
  APP_INTERNET_OFF_TEXT,
  kindAllowed,
  useConnectionsLevel,
} from "utils/connections";

const INTERNET_KEYS: ReadonlySet<PermissionKey> = new Set<PermissionKey>([
  "internet.any",
  "internet.hosts",
]);

type PermissionListProps = {
  details?: Partial<Record<PermissionKey, React.ReactNode>>;
  disabled?: boolean;
  grants: Grants;
  lines: PermissionLine[];
  onToggle: (key: PermissionKey, value: boolean) => void;
};

const PermissionList: FC<PermissionListProps> = ({
  details,
  disabled = false,
  grants,
  lines,
  onToggle,
}) => {
  const internetOff = !kindAllowed("web", useConnectionsLevel());

  return lines.length === 0 ? (
    <p className="empty">No permissions</p>
  ) : (
    <ul className="permissions">
      {lines.map(({ description, isNew, key, reason, required }) => {
        const checked = required || grants[key] === true;

        return (
          <li key={key}>
            <div>
              <span className="description">
                {description}
                {isNew && <em className="badge new">New</em>}
                {required && <em className="badge required">Required</em>}
              </span>
              {reason && <span className="reason">{reason}</span>}
              {internetOff && INTERNET_KEYS.has(key) && (
                <span className="reason connections-off">
                  {APP_INTERNET_OFF_TEXT}
                </span>
              )}
              {details?.[key]}
            </div>
            <button
              aria-checked={checked}
              aria-label={description}
              className={checked ? "switch on" : "switch"}
              disabled={disabled || required}
              onClick={() => onToggle(key, !checked)}
              role="switch"
              type="button"
            >
              <span />
            </button>
          </li>
        );
      })}
    </ul>
  );
};

export default memo(PermissionList);
