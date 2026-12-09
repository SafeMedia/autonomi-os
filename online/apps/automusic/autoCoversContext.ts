import { createContext, useContext } from "react";


export type AutoCoverAsks = {
  want: (address: string) => () => void;
};

export const AutoCoversContext = createContext<AutoCoverAsks | undefined>(
  undefined
);

export const useAutoCovers = (): AutoCoverAsks | undefined =>
  useContext(AutoCoversContext);
