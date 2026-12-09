import { useEffect, useState } from "react";
import {
  type InstalledModel,
  listInstalledModels,
  MODELS_CHANGED_EVENT,
} from "utils/apps/modelStore";

type InstalledModels = {
  loaded: boolean;
  models: InstalledModel[];
};

const NOT_READ: InstalledModels = { loaded: false, models: [] };

const useInstalledModels = (): InstalledModels => {
  const [installed, setInstalled] = useState(NOT_READ);

  useEffect(() => {
    let current = true;
    const read = (): void => {
      listInstalledModels().then((models) => {
        if (current) setInstalled({ loaded: true, models });
      });
    };

    read();
    window.addEventListener(MODELS_CHANGED_EVENT, read);

    return () => {
      current = false;
      window.removeEventListener(MODELS_CHANGED_EVENT, read);
    };
  }, []);

  return installed;
};

export default useInstalledModels;
