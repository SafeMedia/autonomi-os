import { createContext } from "react";
import { type CatalogVideo } from "apps/autotube/catalog";


export type AutoThumbnailAsks = {
  frames: { want: (video: CatalogVideo) => () => void };
  pictures: { want: (address: string) => () => void };
};

export const AutoThumbnailsContext = createContext<
  AutoThumbnailAsks | undefined
>(undefined);
