import { useEffect, useLayoutEffect, useRef } from "react";
import { useProcess } from "contexts/process";
import {
  useForegroundId,
  useSessionActions,
  useStackOrder,
} from "contexts/session";
import { FOCUSABLE_ELEMENT, PREVENT_SCROLL } from "utils/constants";
import { focusWithin, isGoneElement, isKeyboardInMenu } from "utils/keyboard";

type Events = {
  onBlurCapture: (event: React.FocusEvent<HTMLElement>) => void;
  onClickCapture: (event?: React.MouseEvent<HTMLElement>) => void;
  onFocusCapture: (event?: React.FocusEvent<HTMLElement>) => void;
};

type Focusable = Events &
  typeof FOCUSABLE_ELEMENT & {
    zIndex: number;
  };

const isFocusNowhere = (): boolean =>
  !document.activeElement || document.activeElement === document.body;

const useFocusable = (
  id: string,
  callbackEvents?: Partial<Events>,
  focusElement?: HTMLElement | null
): Focusable => {
  const { prependToStack, removeFromStack, setForegroundId } =
    useSessionActions();
  const foregroundId = useForegroundId();
  const stackOrder = useStackOrder();
  const {
    closing = false,
    componentWindow = focusElement,
    minimized = false,
    taskbarEntry,
    url,
  } = useProcess(id);
  const foregroundRef = useRef(foregroundId);
  const zIndex =
    stackOrder.length + (minimized ? 1 : -stackOrder.indexOf(id)) + 1;
  const onBlurCapture: React.FocusEventHandler<HTMLElement> = (event) => {
    const { relatedTarget, target } = event;
    const focusedElement = relatedTarget as HTMLElement | null;
    const focusedOnTaskbarEntry =
      (relatedTarget as HTMLElement) === taskbarEntry;
    const focusedOnTaskbarPeek =
      focusedElement && taskbarEntry?.previousSibling?.contains(focusedElement);
    const focusedOnInsideWindow =
      (focusedElement && componentWindow?.contains(focusedElement)) ||
      isKeyboardInMenu(focusedElement);
    const focusDropped =
      !relatedTarget && document.hasFocus() && isGoneElement(target);

    setForegroundId((currentForegroundId) => {
      if (
        currentForegroundId === id &&
        !focusedOnTaskbarEntry &&
        !focusedOnInsideWindow &&
        !focusDropped
      ) {
        if (focusedOnTaskbarPeek) {
          componentWindow?.focus(PREVENT_SCROLL);
        } else {
          callbackEvents?.onBlurCapture?.(event);
        }

        return focusedOnTaskbarPeek ? currentForegroundId : "";
      }

      return currentForegroundId;
    });
  };
  const moveToFront = (
    event?: React.FocusEvent<HTMLElement> | React.MouseEvent<HTMLElement>
  ): void => {
    const { relatedTarget } = event || {};

    if (componentWindow?.contains(document.activeElement)) {
      prependToStack(id);
      setForegroundId(id);
    } else if (
      !relatedTarget ||
      (document.activeElement as HTMLElement) === taskbarEntry
    ) {
      focusWithin(componentWindow);
      callbackEvents?.onFocusCapture?.(event as React.FocusEvent<HTMLElement>);
    }
  };

  useLayoutEffect(() => {
    if (id === foregroundId) {
      prependToStack(id);
      moveToFront();
    }
  }, [foregroundId, id, moveToFront, prependToStack]);

  useLayoutEffect(() => {
    if (componentWindow && !closing && !minimized) {
      prependToStack(id);
      setForegroundId(id);
    }
  }, [
    closing,
    componentWindow,
    id,
    minimized,
    prependToStack,
    setForegroundId,
    // eslint-disable-next-line react/exhaustive-effect-dependencies
    url,
  ]);

  useLayoutEffect(() => {
    foregroundRef.current = foregroundId;
  }, [foregroundId]);

  useEffect(() => {
    const onFocusOut = ({ relatedTarget, target }: FocusEvent): void => {
      if (
        relatedTarget ||
        foregroundRef.current !== id ||
        !document.hasFocus()
      ) {
        return;
      }

      requestAnimationFrame(() => {
        window.setTimeout(() => {
          if (
            isFocusNowhere() &&
            isGoneElement(target) &&
            (foregroundRef.current === id || !foregroundRef.current) &&
            componentWindow?.isConnected &&
            !componentWindow.closest("[inert]")
          ) {
            focusWithin(componentWindow);
          }
        }, 0);
      });
    };

    componentWindow?.addEventListener("focusout", onFocusOut);

    return () => componentWindow?.removeEventListener("focusout", onFocusOut);
  }, [componentWindow, id]);

  useEffect(() => () => removeFromStack(id), [id, removeFromStack]);

  return {
    onBlurCapture,
    onClickCapture: moveToFront,
    onFocusCapture: moveToFront,
    zIndex,
    ...FOCUSABLE_ELEMENT,
  };
};

export default useFocusable;
