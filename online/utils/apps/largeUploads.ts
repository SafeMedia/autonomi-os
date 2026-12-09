import { getFormattedSize } from "utils/functions";


export const LARGE_UPLOAD_ON_PHONE_BYTES = 100 * 1024 * 1024;

export const UPLOAD_ANYWAY = "Upload anyway";

export const isTouchDevice = (): boolean => {
  try {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: none) and (pointer: coarse)").matches
    );
  } catch {
    return false;
  }
};

export const warnsOfLargeUpload = (size: number): boolean =>
  size > LARGE_UPLOAD_ON_PHONE_BYTES && isTouchDevice();

export type LargeUploadQuestion = {
  appName: string;
  name: string;
  size: number;
};

export const largeUploadText = ({
  appName,
  name,
  size,
}: LargeUploadQuestion): string =>
  `${appName} wants to upload ${name} (${getFormattedSize(size)}). On a phone or tablet, an upload this large can need more memory than the browser allows: the page may close partway through, and the upload stops with it. A computer is safer. If the page closes after you have paid, open the OS again and resume the upload in the Uploads window with the same file: nothing is paid twice.`;
