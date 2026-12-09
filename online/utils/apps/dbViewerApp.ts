import { processIdFor } from "utils/apps/registryState";


export const DBVIEWER_PACK_ID = "dbviewer";

export const dbViewerProcess = (): string => processIdFor(DBVIEWER_PACK_ID);
