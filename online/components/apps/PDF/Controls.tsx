import { basename } from "path";
import type * as PrintJs from "print-js";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Add,
  Check,
  Download,
  Link,
  Print,
  Subtract,
} from "components/apps/PDF//ControlIcons";
import StyledControls from "components/apps/PDF/StyledControls";
import { scales } from "components/apps/PDF/usePDF";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import { copyLink, shareLinkOf } from "components/system/Library/linked";
import { BACK_LABEL } from "components/system/Library/StyledShell";
import {
  LINK_COPIED_TEXT,
  LINK_NOT_COPIED_TEXT,
} from "components/system/Library/texts";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess, useProcessesActions } from "contexts/process";
import Button from "styles/common/Button";
import { subscribeSync, syncRecordOf } from "utils/apps/fileSync";
import { MILLISECONDS_IN_SECOND } from "utils/constants";
import { bufferToUrl, isSafari, label } from "utils/functions";
import { isComposingKey } from "utils/keyboard";

declare global {
  interface Window {
    InstallTrigger?: boolean;
  }
}

const loadPrintJs = (): Promise<typeof PrintJs> => import("print-js");


export const COPY_SHARE_LINK_LABEL = "Copy share link";
export const NO_SHARE_LINK_TITLE =
  "No share link: the OS knows of no public copy of this PDF on the Autonomi network. Open it from its catalog, or upload it.";
const SAID_FOR_MS = 2 * MILLISECONDS_IN_SECOND;

const noAddress = (): undefined => undefined;

const useDraftInput = (
  value: string,
  apply: (draft: string) => void
): React.InputHTMLAttributes<HTMLInputElement> => {
  const [draft, setDraft] = useState<string>();
  const applyDraft = (): void => {
    if (draft !== undefined) apply(draft);
    setDraft(undefined);
  };

  return {
    onBlur: applyDraft,
    onChange: ({ target }) => setDraft(target.value),
    onKeyDown: (event) => {
      if (isComposingKey(event.nativeEvent)) return;
      if (event.key === "Enter") applyDraft();
      else if (event.key === "Escape" && draft !== undefined) {
        event.preventDefault();
        setDraft(undefined);
      }
    },
    value: draft ?? value,
  };
};

const Controls: FC<ComponentProcessProps> = ({ id }) => {
  const { readFile } = useFileSystemActions();
  const { argument } = useProcessesActions();
  const {
    componentWindow,
    count = 0,
    page: currentPage = 1,
    scale = 1,
    subTitle = "",
    url = "",
  } = useProcess(id);
  const pageInput = useDraftInput(String(currentPage), (draft) => {
    const newPage = Number(draft);

    if (Number.isInteger(newPage) && newPage >= 1 && newPage <= count) {
      argument(id, "page", newPage);
      componentWindow
        ?.querySelector(`ol.pages > li:nth-child(${newPage})`)
        ?.scrollIntoView();
    }
  });
  const scaleInput = useDraftInput(`${Math.round(scale * 100)}%`, (draft) => {
    const newScale = Number(draft.replace("%", "")) / 100;

    if (newScale > 0) {
      argument(
        id,
        "scale",
        scales.find((s) => s >= newScale) || scales[scales.length - 1]
      );
    }
  });
  const name = subTitle || basename(url);
  const address = useSyncExternalStore(
    subscribeSync,
    () => (url ? syncRecordOf(url)?.address : undefined),
    noAddress
  );
  const [shared, setShared] = useState<{ copied: boolean }>();
  const said = shared
    ? shared.copied
      ? LINK_COPIED_TEXT
      : LINK_NOT_COPIED_TEXT
    : undefined;

  useEffect(() => {
    const timer = shared
      ? window.setTimeout(() => setShared(undefined), SAID_FOR_MS)
      : undefined;

    return () => window.clearTimeout(timer);
  }, [shared]);

  return (
    <StyledControls role="presentation">
      <div className="side-menu">
        <button
          className="back"
          onClick={() => argument(id, "url", "")}
          type="button"
        >
          {BACK_LABEL}
        </button>
        <span>{name}</span>
      </div>
      <ol>
        {count !== 0 && (
          <li className="pages">
            <input
              aria-label="Page number"
              enterKeyHint="go"
              inputMode="numeric"
              style={{ width: `${String(count).length + 1}ch` }}
              {...pageInput}
            />{" "}
            / {count}
          </li>
        )}
        <li className="scale">
          <Button
            className="subtract"
            disabled={scale <= scales[0] || count === 0}
            onClick={() =>
              argument(id, "scale", scales[scales.indexOf(scale) - 1])
            }
            {...label("Zoom out")}
          >
            <Subtract />
          </Button>
          <input
            aria-label="Zoom level"
            disabled={count === 0}
            enterKeyHint="done"
            {...scaleInput}
          />
          <Button
            className="add"
            disabled={scale >= (scales.at(-1) ?? scale) || count === 0}
            onClick={() =>
              argument(id, "scale", scales[scales.indexOf(scale) + 1])
            }
            {...label("Zoom in")}
          >
            <Add />
          </Button>
        </li>
      </ol>
      <div className="side-menu">
        { }
        <span className="said" role="status">
          {said}
        </span>
        <Button
          className="share"
          disabled={!address}
          onClick={() => {
            if (address) {
              copyLink(shareLinkOf(id, { address, title: name })).then(
                (copied) => setShared({ copied })
              );
            }
          }}
          {...label(said ?? COPY_SHARE_LINK_LABEL)}
          title={
            address ? (said ?? COPY_SHARE_LINK_LABEL) : NO_SHARE_LINK_TITLE
          }
        >
          {shared?.copied ? <Check /> : <Link />}
        </Button>
        <Button
          className="download"
          disabled={count === 0}
          onClick={async () => {
            const link = document.createElement("a");

            link.href = bufferToUrl(await readFile(url));
            link.download = basename(url);

            link.click();
          }}
          {...label("Download")}
        >
          <Download />
        </Button>
        <Button
          disabled={count === 0}
          onClick={async () => {
            if (isSafari()) {
              window.InstallTrigger = true;
              setTimeout(() => {
                delete window.InstallTrigger;
              }, 5 * MILLISECONDS_IN_SECOND);
            }

            const { default: printJs } = await loadPrintJs();

            printJs({
              base64: true,
              printable: (await readFile(url)).toString("base64"),
              type: "pdf",
            });
          }}
          {...label("Print")}
        >
          <Print />
        </Button>
      </div>
    </StyledControls>
  );
};

export default Controls;
