import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import {
  canShareSheet,
  CLOSE_LABEL,
  COPIED_LABEL,
  COPY_LABEL,
  COPY_REFUSED_TEXT,
  leadsElsewhere,
  LINK_LABEL,
  PUBLIC_OS_TEXT,
  SHARE_SHEET_LABEL,
  shareText,
  shownLink,
  startLabel,
} from "components/system/Dialogs/ShareLink/functions";
import StyledShareLink from "components/system/Dialogs/ShareLink/StyledShareLink";
import StyledButton from "components/system/Dialogs/StyledButton";
import useCloseOnEscape from "components/system/Dialogs/useCloseOnEscape";
import {
  getProcess,
  getProcesses,
  useProcess,
  useProcessesActions,
} from "contexts/process";
import Icon from "styles/common/Icon";
import { PREVENT_SCROLL, UNKNOWN_ICON_PATH } from "utils/constants";
import { haltEvent } from "utils/functions";


const COPIED_FOR_MS = 2000;

const ShareLink: FC<ComponentProcessProps> = ({ id }) => {
  const { closeWithTransition } = useProcessesActions();
  const { closing = false, shareLink } = useProcess(id);
  const closeOnEscape = useCloseOnEscape(id);
  const textId = useId();
  const linkId = useId();
  const copyRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // eslint-disable-next-line react/hook-use-state
  const [openedWith] = useState(() => shareLink ?? getProcess(id)?.shareLink);
  const request = openedWith ?? shareLink;
  const toldRef = useRef(false);
  const [withStart, setWithStart] = useState(false);
  const [copied, setCopied] = useState(false);
  const [refused, setRefused] = useState(false);

  const url = useMemo(
    () =>
      request
        ? shownLink(request.link, withStart, request.identity, window.location)
        : "",
    [request, withStart]
  );
  const elsewhere = useMemo(() => leadsElsewhere(window.location), []);
  const sheet = useMemo(() => Boolean(url) && canShareSheet(url), [url]);

  const gone = useCallback((): void => {
    if (!request || toldRef.current) return;

    toldRef.current = true;
    try {
      request.onClose?.();
    } catch (error) {
      console.error("[Share] close", error);
    }
  }, [request]);

  useEffect(() => {
    if (!request && !getProcess(id)?.shareLink) closeWithTransition(id);
  }, [closeWithTransition, id, request]);

  useEffect(() => {
    copyRef.current?.focus(PREVENT_SCROLL);
  }, []);

  useEffect(() => {
    const timer = copied
      ? window.setTimeout(() => setCopied(false), COPIED_FOR_MS)
      : undefined;

    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (closing) gone();
  }, [closing, gone]);

  useEffect(
    () => () => {
      if (!getProcesses()[id]) gone();
    },
    [gone, id]
  );

  const selectLink = useCallback((): void => {
    inputRef.current?.focus(PREVENT_SCROLL);
    inputRef.current?.select();
  }, []);

  const copy = useCallback((): void => {
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setRefused(false);
        setCopied(true);
      })
      .catch(() => {
        setRefused(true);
        selectLink();
      });
  }, [selectLink, url]);

  const shareSheet = useCallback((): void => {
    if (!request) return;

    navigator
      .share({ title: request.link.title || request.name, url })
      .catch(() => {
        // empty
      });
  }, [request, url]);

  const close = useCallback((): void => {
    closeWithTransition(id);
  }, [closeWithTransition, id]);

  // eslint-disable-next-line unicorn/no-null
  if (!request) return null;

  const { start } = request.link;

  return (
    <StyledShareLink onContextMenu={haltEvent} {...closeOnEscape}>
      <figure>
        { }
        <Icon
          alt=""
          imgSize={32}
          src={request.icon || UNKNOWN_ICON_PATH}
          $eager
        />
        <figcaption>
          <p id={textId}>{shareText(request.name, request.link.title)}</p>
          <input
            ref={inputRef}
            aria-describedby={textId}
            aria-label={LINK_LABEL}
            id={linkId}
            onFocus={({ target }) => target.select()}
            spellCheck={false}
            type="text"
            value={url}
            readOnly
          />
          {start ? (
            <label>
              <input
                checked={withStart}
                onChange={({ target }) => setWithStart(target.checked)}
                type="checkbox"
              />
              {startLabel(start)}
            </label>
          ) : undefined}
          {refused ? (
            <p className="refused" role="alert">
              {COPY_REFUSED_TEXT}
            </p>
          ) : undefined}
          {elsewhere ? <p className="note">{PUBLIC_OS_TEXT}</p> : undefined}
        </figcaption>
      </figure>
      <nav>
        {sheet ? (
          <StyledButton onClick={shareSheet} type="button">
            {SHARE_SHEET_LABEL}
          </StyledButton>
        ) : undefined}
        <StyledButton ref={copyRef} onClick={copy} type="button">
          {copied ? COPIED_LABEL : COPY_LABEL}
        </StyledButton>
        <StyledButton onClick={close} type="button">
          {CLOSE_LABEL}
        </StyledButton>
      </nav>
    </StyledShareLink>
  );
};

export default ShareLink;
