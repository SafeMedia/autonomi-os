import { processIdFor } from "utils/apps/registryState";


export const AUTOTUBE_PACK_ID = "autotube";

export const autoTubeProcess = (): string => processIdFor(AUTOTUBE_PACK_ID);
