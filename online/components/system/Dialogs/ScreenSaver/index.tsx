import { useCallback, useEffect, useRef, useState } from "react";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import StyledScreenSaver from "components/system/Dialogs/ScreenSaver/StyledScreenSaver";
import { useFileSystemActions } from "contexts/fileSystem";
import { useProcess, useProcessesActions } from "contexts/process";
import {
  FOCUSABLE_ELEMENT,
  PREVENT_SCROLL,
  TRANSITIONS_IN_MILLISECONDS,
} from "utils/constants";
import { restoreFocus } from "utils/keyboard";

export const SCREEN_SAVER_SANDBOX = "allow-scripts";

const CAPTURE_PASSIVE_EVENT = {
  capture: true,
  passive: true,
} as AddEventListenerOptions;

const triggerEvents = [
  "contextmenu",
  "click",
  "wheel",
  "focus",
  "blur",
  "keyup",
  "keydown",
  "pointerup",
  "pointerdown",
  "pointermove",
  "touchstart",
  "touchend",
  "touchmove",
];

const ScreenSaver: FC<ComponentProcessProps> = ({ id }) => {
  const { close } = useProcessesActions();
  const { title = "", url = "" } = useProcess(id);
  const { readFile } = useFileSystemActions();
  const [srcDoc, setSrcDoc] = useState<Record<string, string>>({});
  const containerRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line react/hook-use-state
  const [focusedElement] = useState(() => document.activeElement);
  const closedRef = useRef(false);
  const loadScreenSaver = useCallback(
    async () =>
      setSrcDoc({
        [url]: (await readFile(url)).toString(),
      }),
    [readFile, url]
  );
  const closeScreenSaver = useCallback(() => {
    closedRef.current = true;

    if (containerRef.current) {
      containerRef.current.style.display = "none";
    }

    close(id);
  }, [close, id]);

  useEffect(
    () => () => {
      if (closedRef.current && focusedElement !== document.body) {
        requestAnimationFrame(() => restoreFocus(focusedElement));
      }
    },
    [focusedElement]
  );

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- False positive: state is only set after an await
    if (url && !srcDoc[url]) loadScreenSaver();
  }, [loadScreenSaver, srcDoc, url]);

  useEffect(() => {
    let armed = false;
    let armTimer = 0;
    const onInput = (event: Event): void => {
      event.stopPropagation();

      if (armed) closeScreenSaver();
    };
    const frame = requestAnimationFrame(() => {
      armTimer = window.setTimeout(() => {
        containerRef.current?.focus(PREVENT_SCROLL);
        armed = true;
      }, TRANSITIONS_IN_MILLISECONDS.DOUBLE_CLICK);
    });

    containerRef.current?.focus(PREVENT_SCROLL);
    triggerEvents.forEach((eventName) =>
      window.addEventListener(eventName, onInput, CAPTURE_PASSIVE_EVENT)
    );

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(armTimer);
      triggerEvents.forEach((eventName) =>
        window.removeEventListener(eventName, onInput, CAPTURE_PASSIVE_EVENT)
      );
    };
  }, [closeScreenSaver]);

  return (
    <StyledScreenSaver ref={containerRef} {...FOCUSABLE_ELEMENT}>
      <iframe
        sandbox={SCREEN_SAVER_SANDBOX}
        srcDoc={srcDoc[url]}
        title={title}
        {...FOCUSABLE_ELEMENT}
      />
    </StyledScreenSaver>
  );
};

export default ScreenSaver;
