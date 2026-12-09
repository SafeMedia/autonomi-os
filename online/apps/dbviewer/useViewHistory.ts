import { useCallback, useState } from "react";


export type View =
  | { kind: "add" }
  | { kind: "details"; source: string }
  | { kind: "raw"; row?: number; source?: string; table?: string }
  | { kind: "search"; page?: number; query?: string }
  | { kind: "settings" }
  | { kind: "start" }
  | { kind: "upload"; source: string };

export const SHEET_KINDS: ReadonlySet<View["kind"]> = new Set([
  "add",
  "details",
  "upload",
]);

export type ViewHistory = {
  back: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  forward: () => void;
  go: (view: View) => void;
  replace: (view: View) => void;
  view: View;
  visited: readonly View[];
};

const MAX_VIEWS = 100;

const START: View = { kind: "start" };

const sameView = (a: View, b: View): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

type History = { index: number; views: View[] };

const useViewHistory = (): ViewHistory => {
  const [history, setHistory] = useState<History>({
    index: 0,
    views: [START],
  });
  const { index, views } = history;
  const go = useCallback(
    (view: View): void =>
      setHistory((current) => {
        if (sameView(current.views[current.index], view)) return current;

        const kept = [...current.views.slice(0, current.index + 1), view].slice(
          -MAX_VIEWS
        );

        return { index: kept.length - 1, views: kept };
      }),
    []
  );
  const replace = useCallback(
    (view: View): void =>
      setHistory((current) => {
        const before = current.views[current.index - 1];

        if (before && sameView(before, view)) {
          return {
            index: current.index - 1,
            views: current.views.filter((_shown, at) => at !== current.index),
          };
        }

        return {
          index: current.index,
          views: current.views.map((shown, at) =>
            at === current.index ? view : shown
          ),
        };
      }),
    []
  );
  const move = useCallback(
    (step: number): void =>
      setHistory((current) => {
        const next = current.index + step;

        return next < 0 || next >= current.views.length
          ? current
          : { ...current, index: next };
      }),
    []
  );
  const back = useCallback((): void => move(-1), [move]);
  const forward = useCallback((): void => move(1), [move]);

  return {
    back,
    canGoBack: index > 0,
    canGoForward: index < views.length - 1,
    forward,
    go,
    replace,
    view: views[index],
    visited: views.slice(0, index + 1),
  };
};

export default useViewHistory;
