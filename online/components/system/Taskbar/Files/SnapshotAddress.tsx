import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useCurrentUser } from "hooks/useCurrentUser";
import { lastBackupText, NOT_BACKED_UP_TEXT } from "hooks/useListBackup";
import { shortAddress } from "utils/apps/autonomiLinks";
import {
  listBackupSnapshot,
  serverListBackupSnapshot,
  subscribeListBackup,
} from "utils/apps/backUpList";


export const SNAPSHOT_ADDRESS_LABEL = "OS snapshot address";
export const COPY_LABEL = "Copy";
export const COPIED_TEXT = "Copied";
export const NOT_COPIED_TEXT =
  "The browser did not let the OS copy it: select the address and copy it yourself.";
const COPIED_MS = 2000;

const SnapshotAddress: FC = () => {
  const wallet = useCurrentUser();
  const { backups } = useSyncExternalStore(
    subscribeListBackup,
    listBackupSnapshot,
    serverListBackupSnapshot
  );
  const last = wallet ? backups[wallet.toLowerCase()] : undefined;
  const [copied, setCopied] = useState<"copied" | "refused">();

  useEffect(() => {
    const timer =
      copied === "copied"
        ? window.setTimeout(() => setCopied(undefined), COPIED_MS)
        : 0;

    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = useCallback(async (): Promise<void> => {
    if (!last) return;

    try {
      await navigator.clipboard.writeText(last.listAddress);
      setCopied("copied");
    } catch {
      setCopied("refused");
    }
  }, [last]);

  return (
    <div className="snapshot">
      <div className="label">{SNAPSHOT_ADDRESS_LABEL}</div>
      {last ? (
        <>
          <p className="address">
            <span title={last.listAddress}>
              {shortAddress(last.listAddress)}
            </span>
            <button
              aria-label={`${COPY_LABEL} the OS snapshot address`}
              className="copy"
              onClick={() => {
                copy().catch(() => {
                  // empty
                });
              }}
              type="button"
            >
              {copied === "copied" ? COPIED_TEXT : COPY_LABEL}
            </button>
          </p>
          <p className="saved">{lastBackupText(last)}</p>
          {copied === "refused" && (
            <p className="refused" role="alert">
              {NOT_COPIED_TEXT} {last.listAddress}
            </p>
          )}
        </>
      ) : (
        <p>{NOT_BACKED_UP_TEXT}</p>
      )}
    </div>
  );
};

export default SnapshotAddress;
