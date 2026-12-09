import { memo, useCallback, useEffect, useId, useRef } from "react";
import useOpenAppStore from "components/apps/AppStore/useOpenAppStore";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import {
  storageFullDialogs,
  storageFullText,
  storageFullTitle,
} from "components/system/Dialogs/StorageFull/functions";
import StyledStorageFull from "components/system/Dialogs/StorageFull/StyledStorageFull";
import { type StorageFullChoice } from "components/system/Dialogs/StorageFull/types";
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


const StorageFull: FC<ComponentProcessProps> = ({ id }) => {
  const { closeWithTransition, title } = useProcessesActions();
  const { closing = false, storageFull } = useProcess(id);
  const openAppStore = useOpenAppStore();
  const closeOnEscape = useCloseOnEscape(id);
  const textId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const requestRef = useRef(storageFull ?? getProcess(id)?.storageFull);
  const choiceRef = useRef<StorageFullChoice>("close");
  const toldRef = useRef(false);

  if (storageFull && !requestRef.current) requestRef.current = storageFull;

  const request = requestRef.current;
  const heading = request ? storageFullTitle(request) : "";

  const gone = useCallback((): void => {
    if (!request) return;

    storageFullDialogs.release(request.identity);
    if (toldRef.current) return;

    toldRef.current = true;
    try {
      request.onClose?.(choiceRef.current);
    } catch (error) {
      console.error(`[${request.identity}] storage dialog close`, error);
    }
  }, [request]);

  useEffect(() => {
    if (!request && !getProcess(id)?.storageFull) closeWithTransition(id);
  }, [closeWithTransition, id, request]);

  useEffect(() => {
    if (heading) title(id, heading);
  }, [heading, id, title]);

  useEffect(() => {
    closeRef.current?.focus(PREVENT_SCROLL);
  }, []);

  useEffect(() => {
    if (closing) gone();
  }, [closing, gone]);

  useEffect(
    () => () => {
      if (!getProcesses()[id]) gone();
    },
    [gone, id]
  );

  const changeLimit = useCallback((): void => {
    choiceRef.current = "change-limit";
    if (request) openAppStore({ app: request.identity, section: "storage" });
    closeWithTransition(id);
  }, [closeWithTransition, id, openAppStore, request]);
  const close = useCallback((): void => {
    closeWithTransition(id);
  }, [closeWithTransition, id]);

  // eslint-disable-next-line unicorn/no-null
  if (!request) return null;

  return (
    <StyledStorageFull
      aria-describedby={textId}
      aria-label={heading}
      onContextMenu={haltEvent}
      role="alertdialog"
      {...closeOnEscape}
    >
      <figure>
        <Icon alt="" imgSize={32} src={request.icon || UNKNOWN_ICON_PATH} />
        <p id={textId}>{storageFullText(request)}</p>
      </figure>
      <nav>
        <StyledButton onClick={changeLimit} type="button">
          Change storage limit
        </StyledButton>
        <StyledButton ref={closeRef} onClick={close} type="button">
          Close
        </StyledButton>
      </nav>
    </StyledStorageFull>
  );
};

export default memo(StorageFull);
