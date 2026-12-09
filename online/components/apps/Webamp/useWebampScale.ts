import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_WEBAMP_SCALE,
  fitWebampToDesktop,
  keepWebampOnDesktop,
  moveScaleDrag,
  type ScaleCorner,
  type ScaleDrag,
  startScaleDrag,
  type WebampBox,
  webampBox,
  webampPositions,
  webampScaleStep,
  webampViewport,
} from "components/apps/Webamp/functions";
import { type WebampCI } from "components/apps/Webamp/types";
import { useSessionActions, useWindowState } from "contexts/session";


type WebampScale = {
  box?: WebampBox;
  onPointerDown: (
    corner: ScaleCorner,
    event: React.PointerEvent<HTMLElement>
  ) => void;
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: React.PointerEvent<HTMLElement>) => void;
};

const currentScale = (): number => window.__webampScale || 1;

const useWebampScale = (
  id: string,
  webamp: undefined | WebampCI,
  ready: boolean,
  applyScale: (scale: number) => void
): WebampScale => {
  const { setWindowStates } = useSessionActions();
  const { scale: savedScale } = useWindowState(id);
  const [box, setBox] = useState<WebampBox>();
  const dragRef = useRef<ScaleDrag & { pointerId: number }>(undefined);

  useEffect(() => {
    if (!ready || !webamp) return;

    let seen: unknown[] = [];
    let doubled = webamp.store.getState().display?.doubled;
    const update = (): void => {
      const state = webamp.store.getState();

      if (state.display?.doubled !== doubled) {
        doubled = state.display?.doubled;

        if (!dragRef.current) {
          queueMicrotask(() => keepWebampOnDesktop(webamp));
        }
      }

      const parts = [
        state.windows,
        state.display?.doubled,
        state.milkdrop?.display,
      ];

      if (parts.every((part, index) => part === seen[index])) return;

      seen = parts;
      setBox(webampBox(state));
    };

    update();

    // eslint-disable-next-line consistent-return
    return webamp.store.subscribe(update);
  }, [ready, webamp]);

  const webampRef = useRef(webamp);
  const readyRef = useRef(ready);
  const preferredRef = useRef(savedScale ?? DEFAULT_WEBAMP_SCALE);

  useEffect(() => {
    webampRef.current = webamp;
    readyRef.current = ready;
    preferredRef.current = savedScale ?? DEFAULT_WEBAMP_SCALE;
  }, [ready, savedScale, webamp]);

  useEffect(() => {
    const fitDesktop = (): void => {
      const { current } = webampRef;

      if (!readyRef.current || !current) return;

      const state = current.store.getState();
      const playerBox = webampBox(state);
      const fitted =
        playerBox &&
        fitWebampToDesktop(
          playerBox,
          webampPositions(state),
          currentScale(),
          preferredRef.current,
          webampScaleStep(window.devicePixelRatio),
          webampViewport()
        );

      if (!fitted) return;

      applyScale(fitted.scale);
      current.store.dispatch({
        positions: fitted.positions,
        type: "UPDATE_WINDOW_POSITIONS",
      });
    };

    window.addEventListener("resize", fitDesktop);

    return () => window.removeEventListener("resize", fitDesktop);
  }, [applyScale]);

  const onPointerDown = useCallback(
    (corner: ScaleCorner, event: React.PointerEvent<HTMLElement>): void => {
      if (!webamp || event.button !== 0) return;

      const state = webamp.store.getState();
      const current = webampBox(state);

      if (!current) return;

      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        ...startScaleDrag(
          current,
          currentScale(),
          corner,
          { x: event.clientX, y: event.clientY },
          webampPositions(state)
        ),
        pointerId: event.pointerId,
      };
    },
    [webamp]
  );
  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>): void => {
      const drag = dragRef.current;

      if (
        !drag ||
        !webamp ||
        event.pointerId !== drag.pointerId ||
        !event.currentTarget.hasPointerCapture(event.pointerId)
      ) {
        return;
      }

      const { positions, scale } = moveScaleDrag(
        drag,
        { x: event.clientX, y: event.clientY },
        webampScaleStep(window.devicePixelRatio),
        webampViewport()
      );

      if (scale === currentScale()) return;

      applyScale(scale);
      webamp.store.dispatch({ positions, type: "UPDATE_WINDOW_POSITIONS" });
    },
    [applyScale, webamp]
  );
  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>): void => {
      const drag = dragRef.current;

      if (!drag || event.pointerId !== drag.pointerId) return;

      dragRef.current = undefined;

      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }

      const scale = currentScale();

      if (scale !== drag.scale) {
        setWindowStates((currentWindowStates) => ({
          ...currentWindowStates,
          [id]: { ...currentWindowStates[id], scale },
        }));
      }
    },
    [id, setWindowStates]
  );

  return { box, onPointerDown, onPointerMove, onPointerUp };
};

export default useWebampScale;
