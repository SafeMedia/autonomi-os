import { createContext, useContext } from "react";
import { type MarkedState } from "components/apps/Marked/useOpenMarkdown";

const MarkedContext = createContext(Object.create(null) as MarkedState);

export const useMarkedContext = (): MarkedState => useContext(MarkedContext);

export default MarkedContext;
