import {
  PUBLIC_FILES_NOTE,
  PUBLIC_NOTE,
} from "components/apps/AutonomiAddFile/functions";
import { type AutonomiPriceRequest } from "components/system/Dialogs/AutonomiPrice/types";
import { type AutonomiPriceQuestion } from "utils/apps/bridgeAutonomi";
import { largeUploadText } from "utils/apps/largeUploads";
import { getFormattedSize } from "utils/functions";


export const AUTONOMI_PRICE_PID = "AutonomiPrice";
export const PAY_DELAY_MS = 500;
export const LARGE_UPLOAD_SIZE = { height: 230, width: 440 };

const UP_TO = "up to ";

export const autonomiPriceText = ({
  appName,
  cost,
  files,
  name,
  size,
}: AutonomiPriceQuestion): string => {
  const several = files !== undefined && files > 1;

  return `${appName} wants to upload ${several ? `${files} files` : name} (${getFormattedSize(size)}). Uploading costs ${
    cost.text.startsWith(UP_TO) ? cost.text : `about ${cost.text}`
  }. ${several ? PUBLIC_FILES_NOTE : PUBLIC_NOTE}`;
};

export const questionText = (request: AutonomiPriceRequest): string =>
  request.large ? largeUploadText(request) : autonomiPriceText(request);
