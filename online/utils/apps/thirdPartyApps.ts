import { isOfficialKey, OFFICIAL_PACK_KEYS } from "utils/apps/officialKeys";
import { type InstalledApp } from "utils/apps/packStore";
import { isShippedAppId } from "utils/apps/registryState";


export const isThirdPartyApp = ({
  identity,
  publisherKey,
}: Pick<InstalledApp, "identity" | "publisherKey">): boolean =>
  !isShippedAppId(identity) && !isOfficialKey(publisherKey, OFFICIAL_PACK_KEYS);
