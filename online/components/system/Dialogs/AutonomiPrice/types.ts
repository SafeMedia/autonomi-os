import { type AutonomiPriceQuestion } from "utils/apps/bridgeAutonomi";
import { type LargeUploadQuestion } from "utils/apps/largeUploads";

type Answering = {
  answer: (yes: boolean) => void;
  icon?: string;
  signal: AbortSignal;
};

export type AutonomiPriceRequest =
  | (Answering & LargeUploadQuestion & { large: true })
  | (AutonomiPriceQuestion & Answering & { large?: false });
