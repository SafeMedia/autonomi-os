import { memo, useCallback, useEffect, useId, useRef, useState } from "react";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import {
  appDialogLabel,
  CANCEL_LABEL,
  OK_LABEL,
  YES_DELAY_MS,
} from "components/system/Dialogs/AppDialog/functions";
import StyledAppDialog from "components/system/Dialogs/AppDialog/StyledAppDialog";
import { type AppDialogAnswer } from "components/system/Dialogs/AppDialog/types";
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


const NOT_OK: AppDialogAnswer = { ok: false };

const AppDialog: FC<ComponentProcessProps> = ({ id }) => {
  const { closeWithTransition, title } = useProcessesActions();
  const { appDialog, closing = false } = useProcess(id);
  const closeOnEscape = useCloseOnEscape(id);
  const textId = useId();
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(appDialog ?? getProcess(id)?.appDialog);
  const toldRef = useRef(false);
  const [armed, setArmed] = useState(false);

  if (appDialog && !requestRef.current) requestRef.current = appDialog;

  const request = requestRef.current;
  const kind = request?.kind;
  const asksOs = kind === "question";

  const tell = useCallback(
    (answer: AppDialogAnswer): void => {
      const told = request?.answer;

      if (!told || toldRef.current) return;

      toldRef.current = true;

      try {
        told(answer);
      } catch (error) {
        console.error(`[${request.appName}] dialog answer`, error);
      }
    },
    [request]
  );

  useEffect(() => {
    if (!request && !getProcess(id)?.appDialog) closeWithTransition(id);
  }, [closeWithTransition, id, request]);

  useEffect(() => {
    if (request) title(id, request.appName);
  }, [id, request, title]);

  useEffect(() => {
    if (kind === "prompt") {
      fieldRef.current?.focus(PREVENT_SCROLL);
      fieldRef.current?.select();
    } else if (asksOs) {
      cancelRef.current?.focus(PREVENT_SCROLL);
    } else {
      okRef.current?.focus(PREVENT_SCROLL);
    }
  }, [asksOs, kind]);

  useEffect(() => {
    const timer = asksOs
      ? window.setTimeout(() => setArmed(true), YES_DELAY_MS)
      : undefined;

    return () => window.clearTimeout(timer);
  }, [asksOs]);

  useEffect(() => {
    const signal = request?.signal;
    const withdraw = (): void => {
      closeWithTransition(id);
    };

    if (signal?.aborted) withdraw();
    else signal?.addEventListener("abort", withdraw, { once: true });

    return () => signal?.removeEventListener("abort", withdraw);
  }, [closeWithTransition, id, request]);

  useEffect(() => {
    if (closing) tell(NOT_OK);
  }, [closing, tell]);

  useEffect(
    () => () => {
      if (!getProcesses()[id]) tell(NOT_OK);
    },
    [id, tell]
  );

  const ok = useCallback((): void => {
    if (asksOs) {
      try {
        request?.onYes?.();
      } catch (error) {
        console.error(`[${request?.appName}] dialog yes`, error);
      }
    }

    tell(
      kind === "prompt"
        ? { ok: true, value: fieldRef.current?.value ?? "" }
        : { ok: true }
    );
    closeWithTransition(id);
  }, [asksOs, closeWithTransition, id, kind, request, tell]);
  const cancel = useCallback((): void => {
    closeWithTransition(id);
  }, [closeWithTransition, id]);

  // eslint-disable-next-line unicorn/no-null
  if (!request || !kind) return null;

  return (
    <StyledAppDialog
      aria-describedby={textId}
      aria-label={appDialogLabel(request.appName, kind)}
      onContextMenu={haltEvent}
      role={kind === "alert" ? "dialog" : "alertdialog"}
      {...closeOnEscape}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!asksOs || armed) ok();
        }}
      >
        <figure>
          <Icon alt="" imgSize={32} src={request.icon || UNKNOWN_ICON_PATH} />
          <div className="words">
            <p id={textId}>{request.message}</p>
            {kind === "prompt" && (
              <input
                ref={fieldRef}
                aria-labelledby={textId}
                autoComplete="off"
                defaultValue={request.defaultValue ?? ""}
                spellCheck={false}
                type="text"
              />
            )}
          </div>
        </figure>
        <nav>
          <StyledButton ref={okRef} disabled={asksOs && !armed} type="submit">
            {asksOs ? request.yes || OK_LABEL : OK_LABEL}
          </StyledButton>
          {kind !== "alert" && (
            <StyledButton ref={cancelRef} onClick={cancel} type="button">
              {CANCEL_LABEL}
            </StyledButton>
          )}
        </nav>
      </form>
    </StyledAppDialog>
  );
};

export default memo(AppDialog);
