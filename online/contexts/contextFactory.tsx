import { createContext, useContext } from "react";
import { reloadIfMadeBefore } from "contexts/contextRerun";

const contextFactory = <T,>(
  useContextState: () => T,
  ContextComponent?: React.JSX.Element
): {
  Provider: FC;
  useContext: () => T;
} => {
  reloadIfMadeBefore(useContextState.name);

  const Context = createContext(Object.create(null) as T);
  const Provider: FC = ({ children }) => (
    <Context value={useContextState()}>
      {children}
      {ContextComponent}
    </Context>
  );
  const useContextValue = (): T => useContext(Context);

  return { Provider, useContext: useContextValue };
};

export default contextFactory;
