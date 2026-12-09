import { useState } from "react";
import { isCatalogFile } from "components/system/Library/items";


export type LibraryFile = {
  catalog?: string;
  file: string;
};

const useLibraryFile = (url = ""): LibraryFile => {
  const [kept, setKept] = useState<string>();
  const handed = isCatalogFile(url) ? url : undefined;

  if (handed && handed !== kept) setKept(handed);

  return { catalog: handed ?? kept, file: handed ? "" : url };
};

export default useLibraryFile;
