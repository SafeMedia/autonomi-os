import { isPublisherKey } from "utils/apps/signature";

export const OFFICIAL_PACK_KEYS: readonly string[] = [
  "aoDkDQLvfpFBVvZZ8fsPUVUmmqwsviX6Qye147Y346M",
];

export const isOfficialKey = (
  key: unknown,
  officialKeys: readonly string[] = OFFICIAL_PACK_KEYS
): key is string => isPublisherKey(key) && officialKeys.includes(key);
