import { memo, useCallback, useEffect, useId, useRef, useState } from "react";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import {
  PAY_DELAY_MS,
  questionText,
} from "components/system/Dialogs/AutonomiPrice/functions";
import StyledAutonomiPrice from "components/system/Dialogs/AutonomiPrice/StyledAutonomiPrice";
import StyledButton from "components/system/Dialogs/StyledButton";
import useCloseOnEscape from "components/system/Dialogs/useCloseOnEscape";
import {
  getProcess,
  getProcesses,
  useProcess,
  useProcessesActions,
} from "contexts/process";
import Icon from "styles/common/Icon";
import { UPLOAD_ANYWAY } from "utils/apps/largeUploads";
import { PREVENT_SCROLL, UNKNOWN_ICON_PATH } from "utils/constants";
import { haltEvent } from "utils/functions";


const AutonomiPrice: FC<ComponentProcessProps> = ({ id }) => {
  const { closeWithTransition, title } = useProcessesActions();
  const { autonomiPrice, closing = false } = useProcess(id);
  const closeOnEscape = useCloseOnEscape(id);
  const textId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const requestRef = useRef(autonomiPrice ?? getProcess(id)?.autonomiPrice);
  const toldRef = useRef(false);
  const [armed, setArmed] = useState(false);

  if (autonomiPrice && !requestRef.current) requestRef.current = autonomiPrice;

  const request = requestRef.current;

  const tell = useCallback(
    (pay: boolean): void => {
      const answer = request?.answer;

      if (!answer || toldRef.current) return;

      toldRef.current = true;

      try {
        answer(pay);
      } catch (error) {
        console.error(`[${request.appName}] price answer`, error);
      }
    },
    [request]
  );

  useEffect(() => {
    if (!request && !getProcess(id)?.autonomiPrice) closeWithTransition(id);
  }, [closeWithTransition, id, request]);

  useEffect(() => {
    if (request) title(id, request.appName);
  }, [id, request, title]);

  useEffect(() => {
    cancelRef.current?.focus(PREVENT_SCROLL);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setArmed(true), PAY_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, []);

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
    if (closing) tell(false);
  }, [closing, tell]);

  useEffect(
    () => () => {
      if (!getProcesses()[id]) tell(false);
    },
    [id, tell]
  );

  const pay = useCallback((): void => {
    tell(true);
    closeWithTransition(id);
  }, [closeWithTransition, id, tell]);
  const cancel = useCallback((): void => {
    closeWithTransition(id);
  }, [closeWithTransition, id]);

  // eslint-disable-next-line unicorn/no-null
  if (!request) return null;

  return (
    <StyledAutonomiPrice
      aria-describedby={textId}
      aria-label={`${request.appName}: upload to Autonomi`}
      onContextMenu={haltEvent}
      role="alertdialog"
      {...closeOnEscape}
    >
      <figure>
        <Icon alt="" imgSize={32} src={request.icon || UNKNOWN_ICON_PATH} />
        <p id={textId}>{questionText(request)}</p>
      </figure>
      <nav>
        <StyledButton
          disabled={!armed}
          onClick={pay}
          title={request.large ? undefined : `${request.cost.atto} attos`}
          type="button"
        >
          {request.large ? UPLOAD_ANYWAY : "Pay"}
        </StyledButton>
        <StyledButton ref={cancelRef} onClick={cancel} type="button">
          Cancel
        </StyledButton>
      </nav>
    </StyledAutonomiPrice>
  );
};

export default memo(AutonomiPrice);
