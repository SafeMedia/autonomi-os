import { processIdFor } from "utils/apps/registryState";


export const AUTOMUSIC_PACK_ID = "automusic";

export const autoMusicProcess = (): string => processIdFor(AUTOMUSIC_PACK_ID);
