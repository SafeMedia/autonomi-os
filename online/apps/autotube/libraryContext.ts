import { createContext } from "react";
import { type Library } from "apps/autotube/library";


export const LibraryContext = createContext<
  Pick<Library, "playlistDefaults" | "videoDefaults"> | undefined
>(undefined);
