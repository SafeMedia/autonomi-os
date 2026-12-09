import {
  createContext,
  useContext,
  useLayoutEffect,
  useSyncExternalStore,
} from "react";
import { reloadIfMadeBefore } from "contexts/contextRerun";

type ActionStateSelectorContext<A, S> = {
  getCurrentState: () => S;
  Provider: FC;
  useContextActions: () => A;
  useStateSelector: <T>(selector: (state: S) => T) => T;
};

const contextActionSelectorFactory = <A, S>(
  useContextState: (getState: () => S) => { actions: A; state: S },
  ContextComponent?: React.JSX.Element
): ActionStateSelectorContext<A, S> => {
  reloadIfMadeBefore(useContextState.name);

  const ActionsContext = createContext(Object.create(null) as A);
  const store = {
    current: Object.create(null) as S,
    listeners: new Set<() => void>(),
  };
  const subscribe = (listener: () => void): (() => void) => {
    store.listeners.add(listener);

    return () => store.listeners.delete(listener);
  };
  const getCurrentState = (): S => store.current;
  const Provider: FC = ({ children }) => {
    const { actions, state } = useContextState(getCurrentState);

    // eslint-disable-next-line react/immutability
    store.current = state;

    useLayoutEffect(() => {
      store.listeners.forEach((listener) => listener());
      // eslint-disable-next-line react/exhaustive-effect-dependencies
    }, [state]);

    return (
      <ActionsContext value={actions}>
        {children}
        {ContextComponent}
      </ActionsContext>
    );
  };

  const useContextActions = (): A => useContext(ActionsContext);
  const useStateSelector = <T,>(selector: (state: S) => T): T =>
    useSyncExternalStore(
      subscribe,
      () => selector(store.current),
      () => selector(store.current)
    );

  return {
    getCurrentState,
    Provider,
    useContextActions,
    useStateSelector,
  };
};

export default contextActionSelectorFactory;
