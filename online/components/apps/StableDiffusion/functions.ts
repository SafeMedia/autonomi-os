const twoDigits = (value: number): string => String(value).padStart(2, "0");

export const defaultImageName = (date: Date): string =>
  `Stable Diffusion ${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())} ${twoDigits(date.getHours())}.${twoDigits(date.getMinutes())}.${twoDigits(date.getSeconds())}.png`;

export const GENERATOR_ERROR_TYPE = /^\[?error\]?$/i;

const DOWNLOAD_FAILED = /failed to fetch|networkerror|load failed/i;
const ERROR_CLASS = /^(?:(?:[A-Z]\w*)?Error:\s*)+/;
const MAX_CAUSE_LENGTH = 200;

export const generationFailureText = (error: string): string => {
  if (DOWNLOAD_FAILED.test(error)) {
    return "Could not generate the picture: the model's files could not be downloaded.";
  }

  const cause = error.replace(ERROR_CLASS, "").replace(/\s+/g, " ").trim();

  if (!cause) return "Could not generate the picture.";

  const short =
    cause.length > MAX_CAUSE_LENGTH
      ? `${cause.slice(0, MAX_CAUSE_LENGTH - 1)}…`
      : cause;

  return `Could not generate the picture: ${/[!.?…]$/.test(short) ? short : `${short}.`}`;
};
