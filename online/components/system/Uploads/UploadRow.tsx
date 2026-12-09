import { memo, useCallback, useEffect, useState } from "react";
import LeftUploadActions from "components/system/Uploads/LeftUploadActions";
import { CloseIcon } from "components/system/Window/Titlebar/WindowActionIcons";
import { shortAddress } from "utils/apps/autonomiLinks";
import {
  answerUpload,
  cancelUpload,
  discardUpload,
  isActiveUpload,
  resumeUpload,
  type UploadItem,
} from "utils/apps/uploads";
import { DEFAULT_LOCALE } from "utils/constants";
import { getFormattedSize, label } from "utils/functions";


export const COPIED_MS = 2000;
export const COPY_REFUSED_TEXT = "Copying was refused. The address:";
export const PRIVATE_TEXT = "Private";
export const BATCH_TITLE = (count: number): string => `${count} files`;
export const PRIVATE_TITLE =
  "A private file: only whoever holds its key can read it. The OS keeps the key with the file.";

const FAILED_PREFIX = /^The upload failed:\s*/;

const dateFormat = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  dateStyle: "medium",
  timeStyle: "short",
});

export const uploadDateText = (time: number): string =>
  Number.isNaN(new Date(time).getTime()) ? "" : dateFormat.format(time);

export const uploadStatusText = ({
  failure,
  state,
  statusText,
}: UploadItem): string => {
  switch (state) {
    case "uploaded":
      return "Uploaded";
    case "failed":
      return `Failed: ${(failure ?? statusText).replace(FAILED_PREFIX, "")}`;
    default:
      return statusText;
  }
};

type UploadRowProps = {
  detailed?: boolean;
  item: UploadItem;
  items?: readonly UploadItem[];
  onOpen?: (address: string) => void;
};

const UploadRow: FC<UploadRowProps> = ({
  detailed = false,
  item,
  items,
  onOpen,
}) => {
  const {
    address,
    answerable,
    cancellable,
    cost,
    finishedAt,
    id,
    left,
    name,
    path,
    progress,
    size,
    source,
    startedAt,
    state,
  } = item;
  const [copied, setCopied] = useState<"copied" | "refused">();
  const active = isActiveUpload(item);
  const files = items ?? [item];
  const several = files.length > 1;
  const title = several ? BATCH_TITLE(files.length) : name || source;
  const names = files.map((file) => file.name);
  const privateFiles = files.every((file) => file.private === true);

  useEffect(() => {
    const timer =
      copied === "copied"
        ? window.setTimeout(() => setCopied(undefined), COPIED_MS)
        : 0;

    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = useCallback(async (): Promise<void> => {
    if (!address) return;

    try {
      await navigator.clipboard.writeText(address);
      setCopied("copied");
    } catch {
      setCopied("refused");
    }
  }, [address]);

  return (
    <li className={`upload ${state}${several ? " batch" : ""}`}>
      <div className="head">
        <span className="name" title={several ? names.join("\n") : title}>
          {title}
        </span>
        {active && cancellable && (
          <button
            className="cancel"
            onClick={() => files.forEach((file) => cancelUpload(file.id))}
            type="button"
            {...label("Cancel", `Cancel the upload of ${title}`)}
          >
            <CloseIcon />
          </button>
        )}
      </div>
      {active &&
        (progress ? (
          <progress
            aria-label={`${title}: records stored`}
            max={progress.total}
            value={progress.done}
          />
        ) : (
          <progress aria-label={`${title}: under way`} />
        ))}
      <p className="status">{uploadStatusText(item)}</p>
      {state === "awaitingConfirmation" && answerable && (
        <div className="actions">
          <button
            aria-label={`Pay for ${title}`}
            className="pay"
            onClick={() => answerUpload(id, true)}
            type="button"
          >
            Pay
          </button>
          <button
            aria-label={`Cancel paying for ${title}`}
            onClick={() => answerUpload(id, false)}
            type="button"
          >
            Cancel
          </button>
        </div>
      )}
      {state === "retained" && left && <LeftUploadActions item={item} />}
      {state === "retained" && !left && (
        <div className="actions">
          <button onClick={() => resumeUpload(id)} type="button">
            Resume
          </button>
          <button onClick={() => discardUpload(id)} type="button">
            Discard
          </button>
        </div>
      )}
      {address && (
        <div className="address">
          <span className="short" title={address}>
            {shortAddress(address)}
          </span>
          <button
            aria-label={`Copy the address of ${title}`}
            onClick={copy}
            type="button"
          >
            {copied === "copied" ? "Copied" : "Copy"}
          </button>
          {onOpen && (
            <button
              onClick={() => onOpen(address)}
              title="Open it in the Autonomi Browser"
              type="button"
            >
              Open
            </button>
          )}
        </div>
      )}
      {address && copied === "refused" && (
        <p className="refused">
          {`${COPY_REFUSED_TEXT} `}
          <span className="full">{address}</span>
        </p>
      )}
      {privateFiles && (
        <div className="address">
          <span className="private" title={PRIVATE_TITLE}>
            {PRIVATE_TEXT}
          </span>
        </div>
      )}
      {several ? (
        <p className="where" title={names.join("\n")}>
          {names.join(", ")}
        </p>
      ) : (
        path && (
          <p className="where" title={path}>
            {path}
          </p>
        )
      )}
      {detailed && (
        <p className="details">
          <span>{source}</span>
          <span>{uploadDateText(finishedAt ?? startedAt)}</span>
          <span>
            {getFormattedSize(
              several ? files.reduce((sum, file) => sum + file.size, 0) : size
            )}
          </span>
          {cost && <span title={`${cost.atto} attos`}>{cost.text}</span>}
        </p>
      )}
    </li>
  );
};

export default memo(UploadRow);
