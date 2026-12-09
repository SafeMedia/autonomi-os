import { useEffect, useSyncExternalStore } from "react";
import {
  loadSyncRecords,
  serverSyncSnapshot,
  subscribeSync,
  syncSnapshot,
} from "utils/apps/fileSync";


export const COUNTING_TEXT = "Counting...";

const AutonomiFilesCount: FC = () => {
  const { loaded, records } = useSyncExternalStore(
    subscribeSync,
    syncSnapshot,
    serverSyncSnapshot
  );

  useEffect(() => {
    loadSyncRecords();
  }, []);

  return <p>{loaded ? records.size : COUNTING_TEXT}</p>;
};

export default AutonomiFilesCount;
