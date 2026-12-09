import { useSyncExternalStore } from "react";
import {
  hiddenCatalogs,
  subscribeHiddenCatalogs,
} from "utils/apps/defaultCatalogs";


const NONE: ReadonlySet<string> = new Set();

const serverSnapshot = (): ReadonlySet<string> => NONE;

const useHiddenCatalogs = (): ReadonlySet<string> =>
  useSyncExternalStore(subscribeHiddenCatalogs, hiddenCatalogs, serverSnapshot);

export default useHiddenCatalogs;
