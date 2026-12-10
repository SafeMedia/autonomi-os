import { dirname } from "path";
import { memo, useCallback, useEffect, useState } from "react";
import {
  COPIED_MS,
  COPY_REFUSED_TEXT,
  PRIVATE_TEXT,
  uploadDateText,
} from "components/system/Uploads/UploadRow";
import { shortAddress } from "utils/apps/autonomiLinks";
import {
  linkOf,
  type MyFile,
  type UnreadReason,
} from "utils/apps/myAutonomiFiles";
import { getFormattedSize } from "utils/functions";


export const COPY_LINK_TEXT = "Copy link";
export const OPEN_FOLDER_TEXT = "Open folder";
export const LINK_REFUSED_TEXT = "Copying was refused. The link:";
export const NO_LINK_TEXT = "Its key could not be made into a link.";
export const PRIVATE_FILE_TITLE =
  "A private file: only whoever holds its key can read it. Its link and its Autonomi file (.ant) hold the key.";
export const UNREAD_TEXTS: Readonly<Record<UnreadReason, string>> = {
  large: "Too large to read here: Open reads it.",
  unreadable: "This Autonomi file could not be read.",
};

export const filesCountText = (count: number): string =>
  count === 1 ? "1 file" : `${count} files`;

export const uploadedFromText = (path: string): string =>
  `Uploaded from ${path}`;

type MyFileRowProps = {
  file: MyFile;
  onOpen: (url: string) => void;
  onOpenFolder: (folder: string) => void;
};

const MyFileRow: FC<MyFileRowProps> = ({ file, onOpen, onOpenFolder }) => {
  const { address, antPaths, count, from, kind, name, paths, unread } = file;
  const [copied, setCopied] = useState<"copied" | "refused">();
  const [refusedText, setRefusedText] = useState("");
  const [noLink, setNoLink] = useState(false);
  const linkable =
    address === undefined &&
    (file.record !== undefined || file.antBytes !== undefined);
  const details = [
    file.source,
    file.uploadedAt === undefined ? "" : uploadDateText(file.uploadedAt),
    file.size === undefined ? "" : getFormattedSize(file.size),
  ].filter(Boolean);

  useEffect(() => {
    const timer =
      copied === "copied"
        ? window.setTimeout(() => setCopied(undefined), COPIED_MS)
        : 0;

    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = useCallback(async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("copied");
    } catch {
      setRefusedText(text);
      setCopied("refused");
    }
  }, []);
  const copyLink = useCallback((): void => {
    const link = linkOf(file);

    if (link) {
      copy(link);
    } else {
      setNoLink(true);
    }
  }, [copy, file]);
  const open = useCallback((): void => {
    const where = address ?? antPaths[0] ?? linkOf(file);

    if (where) {
      onOpen(where);
    } else {
      setNoLink(true);
    }
  }, [address, antPaths, file, onOpen]);

  return (
    <li className="upload my-file" data-kind={kind}>
      <div className="head">
        <span className="name" title={name}>
          {name}
        </span>
        {count !== undefined && (
          <span className="count">{filesCountText(count)}</span>
        )}
      </div>
      <div className="address">
        {address !== undefined && (
          <span className="short" title={address}>
            {shortAddress(address)}
          </span>
        )}
        {kind === "private" && (
          <span className="private" title={PRIVATE_FILE_TITLE}>
            {PRIVATE_TEXT}
          </span>
        )}
        {unread && <span className="unread">{UNREAD_TEXTS[unread]}</span>}
        {address !== undefined && (
          <button
            aria-label={`Copy the address of ${name}`}
            onClick={() => copy(address)}
            type="button"
          >
            {copied === "copied" ? "Copied" : "Copy"}
          </button>
        )}
        {linkable && (
          <button
            aria-label={`Copy the link of ${name}`}
            onClick={copyLink}
            type="button"
          >
            {copied === "copied" ? "Copied" : COPY_LINK_TEXT}
          </button>
        )}
        <button
          aria-label={`Open ${name}`}
          onClick={open}
          title="Open it in the Autonomi Browser"
          type="button"
        >
          Open
        </button>
      </div>
      {copied === "refused" && (
        <p className="refused">
          {`${address === undefined ? LINK_REFUSED_TEXT : COPY_REFUSED_TEXT} `}
          <span className="full">{refusedText}</span>
        </p>
      )}
      {noLink && <p className="refused">{NO_LINK_TEXT}</p>}
      {paths.length + antPaths.length > 0 && (
        <ul className="places">
          {[...paths, ...antPaths].map((path) => (
            <li key={path}>
              <span className="where" title={path}>
                {path}
              </span>
              <button
                aria-label={`Open the folder of ${path}`}
                onClick={() => onOpenFolder(dirname(path))}
                type="button"
              >
                {OPEN_FOLDER_TEXT}
              </button>
            </li>
          ))}
        </ul>
      )}
      {from !== undefined && (
        <p className="where" title={from}>
          {uploadedFromText(from)}
        </p>
      )}
      {details.length > 0 && (
        <p className="details">
          {details.map((detail) => (
            <span key={detail}>{detail}</span>
          ))}
        </p>
      )}
    </li>
  );
};

export default memo(MyFileRow);
