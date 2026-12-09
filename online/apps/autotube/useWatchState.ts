import { useCallback, useRef, useState } from "react";
import {
  EMPTY_WATCH_STATE,
  loadWatchState,
  saveWatchState,
  type WatchState,
} from "apps/autotube/watchState";


export type WatchHandle = {
  change: (change: (current: WatchState) => WatchState) => void;
  clear: () => Promise<boolean>;
  state: WatchState;
};

const useWatchState = (keep: boolean): WatchHandle => {
  const [state, setState] = useState<WatchState>(loadWatchState);
  const keepRef = useRef(keep);

  keepRef.current = keep;

  const change = useCallback(
    (changeOf: (current: WatchState) => WatchState): void => {
      if (!keepRef.current) return;

      const saved = saveWatchState(changeOf);

      setState((current) => saved ?? changeOf(current));
    },
    []
  );
  const clear = useCallback((): Promise<boolean> => {
    const saved = saveWatchState(() => EMPTY_WATCH_STATE);

    if (saved) setState(saved);

    return Promise.resolve(Boolean(saved));
  }, []);

  return { change, clear, state: keep ? state : EMPTY_WATCH_STATE };
};

export default useWatchState;
